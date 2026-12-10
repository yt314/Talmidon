using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;
using Talmidon.Infrastructure.Data;
using Talmidon.Infrastructure.Email;

namespace Talmidon.Tests;

/// <summary>
/// מריץ את ה-API האמיתי (כולל Identity, JWT, Hangfire, ה-DbContext האמיתי) מול בסיס נתונים
/// ייעודי לבדיקות על אותו Postgres של הפיתוח (talmidon_test) — לא Testcontainers ולא מוקים,
/// כדי לבדוק בפועל את ה-Global Query Filters של הבידוד הרב-דיירי ואת שאילתות ה-Npgsql האמיתיות.
///
/// ההגדרות מוזרקות כמשתני סביבה (לא ConfigureAppConfiguration!) לפני שהמארח נבנה: Program.cs
/// קורא כמה ערכים ישירות מ-builder.Configuration בשורות עליונות (top-level statements), עוד
/// לפני ש-WebApplicationFactory מספיקה להחיל את שכבת ה-ConfigureAppConfiguration שלה — וזה
/// גרם בפועל לפער שקט בין המפתח שחתם את ה-JWT (נקרא באיחור, דרך IOptions) למפתח שאימת אותו
/// (נקרא מוקדם, ישירות). משתני סביבה כבר בתוך ה-ConfigurationManager הבסיסי מהרגע הראשון.
/// </summary>
public class TalmidonWebApplicationFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string TestConnectionString =
        "Host=localhost;Port=5432;Database=talmidon_test;Username=talmidon;Password=talmidon_dev_pw";

    public TalmidonWebApplicationFactory()
    {
        Environment.SetEnvironmentVariable("ConnectionStrings__Default", TestConnectionString);
        Environment.SetEnvironmentVariable("Jwt__SecretKey", "test-only-signing-key-not-for-production-0123456789ABCDEF");
        Environment.SetEnvironmentVariable("App__ClientUrl", "http://localhost:4200");
        // TestServer מציג "כתובת" מקור אחת לכל הבקשות, כך שכל הבדיקות המקבילות
        // היו חולקות את אותה מכסת קצב בפועל — מגדילים אותה משמעותית רק כאן.
        Environment.SetEnvironmentVariable("RateLimiting__Auth__PermitLimit", "100000");
        Environment.SetEnvironmentVariable("RateLimiting__Auth__WindowMinutes", "1");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");

        // סביבת Development רושמת כל שאילתה ביומן. בריצה מקומית זה שימושי, אבל ב-CI הפלט
        // מגיע לעשרות אלפי שורות והודעת הכישלון עצמה נבלעת בהן — כלומר בדיוק כשצריך את
        // היומן, אי אפשר לקרוא אותו. אזהרות ומעלה נשארות.
        builder.ConfigureLogging(logging =>
        {
            logging.AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning);
            logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
            logging.AddFilter("Microsoft.Hosting", LogLevel.Warning);
            logging.AddFilter("Hangfire", LogLevel.Warning);
        });

        // אין שרת דואר בבדיקות, וכל הרשמה הייתה מייצרת עקבת מחסנית שלמה של
        // "Connection refused". במקום לשלוח, נרשם — כך גם היומן נשאר קריא וגם
        // אפשר לבדוק בפועל שהודעה יצאה למי שהיא מיועדת לה.
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IEmailSender>(SentEmails);

            // מוסיף את הבקרים שבפרויקט הבדיקות (ThrowingTestController) לאפליקציה
            // שרצה כאן בלבד. בלעדיו אי אפשר לגרום לחריגה אמיתית לעבור את כל הצינור,
            // ויומן התקלות היה נבדק רק מול מוק — כלומר לא נבדק.
            services.AddControllers().AddApplicationPart(typeof(TalmidonWebApplicationFactory).Assembly);

            RemoveJobServer(services);
        });
    }

    /// <summary>
    /// שרת Hangfire מריץ את המשימות החוזרות לפי השעון: תזכורות בכל שעה עגולה, ייצור סדרות
    /// בחצות. בבדיקות זה אומר שמשימה אמיתית רצה מעל נתוני הבדיקות רק כשהריצה חוצה שעה
    /// עגולה — לא צפוי, ולא תלוי בבדיקה. המשימות עצמן נבדקות בקריאה ישירה
    /// (BackgroundJobTests); הרישום שלהן ולוח הבקרה נשארים, רק השרת שמריץ אותן לא עולה.
    /// </summary>
    public static void RemoveJobServer(IServiceCollection services)
    {
        var hangfire = typeof(Hangfire.BackgroundJobServerHostedService).Assembly;
        foreach (var hosted in services
            .Where(d => d.ServiceType == typeof(IHostedService)
                && (d.ImplementationType?.Assembly == hangfire
                    || d.ImplementationFactory?.Method.DeclaringType?.Assembly == hangfire))
            .ToList())
            services.Remove(hosted);
    }

    /// <summary>הדואר שנשלח מתחילת הריצה. הבדיקות מסננות לפי הנמען, שהוא ייחודי לכל בדיקה.</summary>
    public RecordingEmailSender SentEmails { get; } = new();

    /// <summary>שולח דואר שרק רושם. קיים כדי שהבדיקות לא ינסו להתחבר ל-SMTP.</summary>
    public sealed class RecordingEmailSender : IEmailSender
    {
        private readonly List<SentEmail> _sent = [];
        private readonly Lock _gate = new();

        public Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default)
        {
            lock (_gate) _sent.Add(new SentEmail(toEmail, subject, htmlBody));
            return Task.CompletedTask;
        }

        public IReadOnlyList<SentEmail> To(string email)
        {
            lock (_gate) return _sent.Where(e => e.To == email).ToList();
        }
    }

    public record SentEmail(string To, string Subject, string HtmlBody);

    /// <summary>
    /// נקרא אוטומטית ע"י xUnit לפני כל הבדיקות באוסף. חייב לרוץ על DbContext עצמאי, לפני כל
    /// גישה ל-Services — גישה ל-Services מפעילה את המארח (כולל SeedRolesAsync ב-Program.cs),
    /// וזה נכשל אם הטבלאות עוד לא קיימות. לכן מריצים מיגרציות ראשונות, ורק אז נוגעים במארח.
    /// </summary>
    public async ValueTask InitializeAsync()
    {
        await RecreateDatabaseAsync();

        var options = new DbContextOptionsBuilder<TalmidonDbContext>()
            .UseNpgsql(TestConnectionString)
            .Options;
        await using var db = new TalmidonDbContext(options, new Talmidon.Infrastructure.Multitenancy.NullCurrentTenant());
        await db.Database.MigrateAsync();
    }

    /// <summary>
    /// כל ריצה מתחילה מבסיס נתונים ריק: מוחקים אותו (אם קיים) ויוצרים מחדש דרך בסיס התחזוקה
    /// "postgres", ואז המיגרציות בונות אותו מאפס.
    ///
    /// קודם הוא נוצר רק אם היה חסר, ונשאר מריצה לריצה. ב-CI זה לא משנה (כל ריצה מקבלת שרת
    /// חדש), אבל במחשב של המפתחת הנתונים הצטברו — אלפי משתמשים מכל הריצות הקודמות — וגרוע
    /// מזה, מעבר בין ענפים השאיר בו מיגרציות שהקוד הנוכחי לא מכיר, כך שהבדיקות רצו מול סכמה
    /// שונה מזו שב-CI. עכשיו ריצה מקומית רואה בדיוק מה ש-CI רואה.
    /// </summary>
    private static async Task RecreateDatabaseAsync()
    {
        var builder = new NpgsqlConnectionStringBuilder(TestConnectionString);
        var databaseName = builder.Database!;
        // מחיקה של בסיס נתונים שלם: רק כזה שנועד לבדיקות, גם אם מישהו ישנה את המחרוזת למעלה
        if (!databaseName.EndsWith("_test", StringComparison.Ordinal))
            throw new InvalidOperationException(
                $"The test database is dropped at the start of every run, so its name must end in _test (got '{databaseName}').");
        builder.Database = "postgres";

        await using var maintenanceConnection = new NpgsqlConnection(builder.ConnectionString);
        await maintenanceConnection.OpenAsync();

        // FORCE מנתק חיבורים שנשארו פתוחים, למשל מריצה קודמת שנעצרה באמצע
        await using var dropCommand = new NpgsqlCommand(
            $"DROP DATABASE IF EXISTS \"{databaseName}\" WITH (FORCE)", maintenanceConnection);
        await dropCommand.ExecuteNonQueryAsync();

        await using var createCommand = new NpgsqlCommand($"CREATE DATABASE \"{databaseName}\"", maintenanceConnection);
        await createCommand.ExecuteNonQueryAsync();
    }
}
