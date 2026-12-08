using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using MimeKit;
using Talmidon.Infrastructure.Email;

namespace Talmidon.Tests;

/// <summary>
/// שני הדרכים שבהן מייל יוצא בפועל: Brevo (Web API, בייצור) ו-SMTP (Mailpit בפיתוח, או
/// ספק אמיתי). שאר הבדיקות רושמות מייל במקום לשלוח, ולכן אלה הבדיקות היחידות שרואות
/// מה באמת עובר בחוט — ושמייל שנכשל נזרק, כדי שמי שקרא לו ירשום את התקלה.
/// </summary>
public class EmailSenderTests
{
    private const string Subject = "תזכורת: שיעור של נועה מחר";
    private const string Html = "<p>שלום, <b>מחר</b> בשעה 16:00.</p>";

    private static readonly EmailSettings From = new() { FromAddress = "no-reply@talmidon.test", FromName = "תלמידון" };

    // ----- Brevo -----

    [Fact]
    public async Task Brevo_PostsTheMessageWithTheKeyInItsHeader()
    {
        var http = new FakeHttp(_ => FakeHttp.Json("""{"messageId":"<1@brevo>"}""", HttpStatusCode.Created));

        await Brevo(http).SendAsync("parent@example.com", Subject, Html);

        var request = Assert.Single(http.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal("https://api.brevo.com/v3/smtp/email", request.Uri.ToString());
        Assert.Equal("brevo-test-key", Assert.Single(request.Message.Headers.GetValues("api-key")));

        var body = JsonDocument.Parse(request.Body).RootElement;
        Assert.Equal("no-reply@talmidon.test", body.GetProperty("sender").GetProperty("email").GetString());
        Assert.Equal("תלמידון", body.GetProperty("sender").GetProperty("name").GetString());
        Assert.Equal("parent@example.com", body.GetProperty("to")[0].GetProperty("email").GetString());
        Assert.Equal(Subject, body.GetProperty("subject").GetString());
        Assert.Equal(Html, body.GetProperty("htmlContent").GetString());
    }

    /// <summary>מייל שלא יצא חייב להיזרק: מי שקרא לו (משימת רקע, הרשמה) רושם את התקלה ביומן.</summary>
    [Fact]
    public async Task Brevo_ARefusedMessage_Throws_WithWhatBrevoSaid()
    {
        var http = new FakeHttp(_ => FakeHttp.Json("""{"code":"unauthorized","message":"Key not found"}""",
            HttpStatusCode.Unauthorized));

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Brevo(http).SendAsync("parent@example.com", Subject, Html));

        Assert.Contains("401", error.Message);
        Assert.Contains("Key not found", error.Message);
    }

    // ----- SMTP -----

    [Fact]
    public async Task Smtp_DeliversTheMessage()
    {
        using var server = new FakeSmtpServer();

        await Smtp(server.Port).SendAsync("parent@example.com", Subject, Html);

        var message = await server.ReceivedAsync();
        Assert.Equal("no-reply@talmidon.test", Assert.Single(message.From.Mailboxes).Address);
        Assert.Equal("תלמידון", message.From.Mailboxes.Single().Name);
        Assert.Equal("parent@example.com", Assert.Single(message.To.Mailboxes).Address);
        Assert.Equal(Subject, message.Subject);
        Assert.Equal(Html, message.HtmlBody?.Trim());
        Assert.DoesNotContain(server.Commands, c => c.StartsWith("AUTH"));
    }

    [Fact]
    public async Task Smtp_SignsInWhenAUserIsConfigured()
    {
        using var server = new FakeSmtpServer();
        // נוצרת בכל ריצה: אין כאן סיסמה אמיתית, ואין סיבה שתיראה כמו אחת בקוד
        var secret = Guid.NewGuid().ToString("N");

        await Smtp(server.Port, "mailer", secret).SendAsync("parent@example.com", Subject, Html);

        await server.ReceivedAsync();
        var auth = Assert.Single(server.Commands, c => c.StartsWith("AUTH PLAIN"));
        var credentials = Encoding.UTF8.GetString(Convert.FromBase64String(auth["AUTH PLAIN ".Length..]));
        Assert.Equal($"\0mailer\0{secret}", credentials);
    }

    [Fact]
    public async Task Smtp_AnUnreachableServer_Throws()
    {
        // פורט שנפתח ונסגר מיד: אין שם איש
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();

        await Assert.ThrowsAnyAsync<SocketException>(() => Smtp(port).SendAsync("parent@example.com", Subject, Html));
    }

    // ----- עזר -----

    private static BrevoEmailSender Brevo(FakeHttp http) =>
        new(http.Client(), Options.Create(From), Options.Create(new BrevoSettings { ApiKey = "brevo-test-key" }),
            NullLogger<BrevoEmailSender>.Instance);

    private static SmtpEmailSender Smtp(int port, string? username = null, string? password = null) =>
        new(Options.Create(new EmailSettings
        {
            Host = "127.0.0.1",
            Port = port,
            FromAddress = From.FromAddress,
            FromName = From.FromName,
            Username = username,
            Password = password
        }), NullLogger<SmtpEmailSender>.Instance);

    /// <summary>
    /// שרת SMTP זעיר לחיבור אחד: עונה "בסדר" על כל שלב, רושם את הפקודות ושומר את ההודעה.
    /// מספיק כדי לראות מה MailKit שולח בפועל, בלי Mailpit ובלי רשת.
    /// </summary>
    private sealed class FakeSmtpServer : IDisposable
    {
        private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
        private readonly Task<MimeMessage> _received;

        public FakeSmtpServer()
        {
            _listener.Start();
            _received = ServeOneAsync();
        }

        public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

        public List<string> Commands { get; } = [];

        public Task<MimeMessage> ReceivedAsync() => _received.WaitAsync(TimeSpan.FromSeconds(10));

        private async Task<MimeMessage> ServeOneAsync()
        {
            using var client = await _listener.AcceptTcpClientAsync();
            await using var stream = client.GetStream();
            using var reader = new StreamReader(stream, Encoding.ASCII);
            await using var writer = new StreamWriter(stream, Encoding.ASCII) { NewLine = "\r\n", AutoFlush = true };

            await writer.WriteLineAsync("220 fake.test ESMTP");
            MimeMessage? message = null;
            while (await reader.ReadLineAsync() is { } line)
            {
                Commands.Add(line);
                var verb = line.Split(' ')[0].ToUpperInvariant();
                switch (verb)
                {
                    case "EHLO":
                        await writer.WriteLineAsync("250-fake.test");
                        await writer.WriteLineAsync("250 AUTH PLAIN");
                        break;
                    case "AUTH":
                        await writer.WriteLineAsync("235 2.7.0 Authenticated");
                        break;
                    case "DATA":
                        await writer.WriteLineAsync("354 End data with <CR><LF>.<CR><LF>");
                        var data = new StringBuilder();
                        while (await reader.ReadLineAsync() is { } dataLine && dataLine != ".")
                            data.Append(dataLine.StartsWith("..") ? dataLine[1..] : dataLine).Append("\r\n");
                        message = await MimeMessage.LoadAsync(new MemoryStream(Encoding.ASCII.GetBytes(data.ToString())));
                        await writer.WriteLineAsync("250 2.0.0 Queued");
                        break;
                    case "QUIT":
                        await writer.WriteLineAsync("221 2.0.0 Bye");
                        return message ?? throw new InvalidOperationException("QUIT before any message.");
                    default:
                        await writer.WriteLineAsync("250 2.0.0 OK");
                        break;
                }
            }

            return message ?? throw new InvalidOperationException("The connection closed before any message.");
        }

        public void Dispose() => _listener.Stop();
    }
}
