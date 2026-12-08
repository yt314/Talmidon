using System.Net;
using System.Text;

namespace Talmidon.Tests;

/// <summary>
/// שרת HTTP מדומה לבדיקות של מי שמדבר עם ספק חיצוני: כל בקשה נרשמת (שיטה, כתובת,
/// גוף, כותרות), והתשובה נקבעת לפי הבקשה. כך בודקים גם מה נשלח לספק וגם איך מגיבים
/// לכל מה שהוא יכול להחזיר — בלי רשת ובלי מפתח.
/// </summary>
public sealed class FakeHttp(Func<FakeHttp.Request, HttpResponseMessage> respond) : HttpMessageHandler
{
    public sealed record Request(HttpMethod Method, Uri Uri, string Body, HttpRequestMessage Message)
    {
        public string Path => Uri.AbsolutePath;
    }

    private readonly List<Request> _requests = [];

    public IReadOnlyList<Request> Requests => _requests;

    public HttpClient Client() => new(this);

    public static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage message, CancellationToken ct)
    {
        var body = message.Content is null ? "" : await message.Content.ReadAsStringAsync(ct);
        var request = new Request(message.Method, message.RequestUri!, body, message);
        _requests.Add(request);
        return respond(request);
    }
}
