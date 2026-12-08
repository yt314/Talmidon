using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;

namespace Talmidon.Tests;

/// <summary>
/// המגבלה על /api/auth/* (Program.cs, מדיניות "auth") מעולם לא נבדקה: ה-fixture המשותף
/// (TalmidonWebApplicationFactory) מנפח אותה בכוונה ל-100000 כדי לא להפריע לשאר הבדיקות, כי כל
/// הבקשות מגיעות דרך TestServer עם "כתובת מקור" זהה. כדי לבדוק את ההגבלה עצמה צריך host נפרד
/// עם מכסה קטנה משלו — לא ניתן להשתמש ב-fixture המשותף לזה.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class RateLimitingTests
{
    [Fact]
    public async Task Login_ExceedingThePermitLimit_Returns429()
    {
        using var factory = new RateLimitedFactory(permitLimit: 3);
        var client = factory.CreateClient();

        for (var i = 0; i < 3; i++)
        {
            var response = await client.PostAsJsonAsync("/api/auth/login", new { email = "nobody@example.com", password = "WrongPass123" });
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }

        var overLimit = await client.PostAsJsonAsync("/api/auth/login", new { email = "nobody@example.com", password = "WrongPass123" });
        Assert.Equal(HttpStatusCode.TooManyRequests, overLimit.StatusCode);
    }

    /// <summary>
    /// אותה תשתית כמו TalmidonWebApplicationFactory, רק עם מכסת קצב אמיתית (קטנה) במקום המנופחת.
    /// לא יורשת ממנה ולא נוגעת ב-fixture המשותף.
    ///
    /// המכסה הקטנה נקבעת ב-UseSetting, שחל על המארח הזה בלבד — לא במשתנה סביבה. משתנה סביבה
    /// שייך לכל התהליך: כשהבדיקה הזו רצה לפני שהמארח המשותף נבנה, הוא נבנה עם מכסה של 3, וכל
    /// בדיקה אחריו קיבלה 429 כבר בהרשמה.
    /// </summary>
    private sealed class RateLimitedFactory(int permitLimit) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseSetting("ConnectionStrings:Default", TalmidonWebApplicationFactory.TestConnectionString);
            builder.UseSetting("Jwt:SecretKey", "test-only-signing-key-not-for-production-0123456789ABCDEF");
            builder.UseSetting("App:ClientUrl", "http://localhost:4200");
            builder.UseSetting("RateLimiting:Auth:PermitLimit", permitLimit.ToString());
            builder.UseSetting("RateLimiting:Auth:WindowMinutes", "1");
            builder.UseEnvironment("Development");
            builder.ConfigureTestServices(TalmidonWebApplicationFactory.RemoveJobServer);
        }
    }
}
