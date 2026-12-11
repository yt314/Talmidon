using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Infrastructure.Identity;

namespace Talmidon.Tests;

/// <summary>
/// הצד הלא-מאושר של האימות: קישורים פגומים מהמייל, סיסמה שאינה עומדת בכללים, חשבון
/// שננעל, וחשבון שנמחק בזמן שהיה מחובר. אף אחד מהם לא צריך להפיל את השרת או לחשוף
/// יותר ממה שנחוץ, ומי שנכשלת צריכה לדעת מה לעשות עכשיו.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class AuthLinkTests(TalmidonWebApplicationFactory factory)
{
    /// <summary>הכללים ב-Identity: לפחות 8 תווים, וגם ספרה, אות קטנה ואות גדולה.</summary>
    [Fact]
    public async Task Register_WithAPasswordThatBreaksTheRules_SaysWhy_AndCreatesNoAccount()
    {
        var anon = factory.CreateClient();
        var email = TestHelpers.UniqueEmail("weak");

        var response = await anon.PostAsJsonAsync("/api/auth/register",
            new { email, password = new string('a', 10), fullName = "מורה" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<ErrorsDto>();
        Assert.NotEmpty(body!.Errors);
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        Assert.Null(await users.FindByEmailAsync(email));
    }

    /// <summary>
    /// הקישור במייל נפתח בדפדפן, ולכן כל כישלון מפנה חזרה למסך הכניסה עם confirmed=0
    /// ולא עונה בשגיאה — מקישור חסר, דרך משתמש שאינו קיים, ועד אסימון שנחתך או שאינו שלו.
    /// </summary>
    [Theory]
    [InlineData("missing")]
    [InlineData("unknown-user")]
    [InlineData("not-base64")]
    [InlineData("wrong-token")]
    public async Task ABadConfirmationLink_LeadsBackToTheLoginScreen(string kind)
    {
        var userId = await UnconfirmedUserAsync();
        var url = kind switch
        {
            "missing" => "/api/auth/confirm-email",
            "unknown-user" => $"/api/auth/confirm-email?userId={Guid.NewGuid()}&token={Encode("token")}",
            "not-base64" => $"/api/auth/confirm-email?userId={userId}&token=%25%25%25",
            _ => $"/api/auth/confirm-email?userId={userId}&token={Encode("not-the-real-token")}"
        };
        var browser = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        var response = await browser.GetAsync(url);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.EndsWith("/login?confirmed=0", response.Headers.Location!.ToString());
        Assert.Contains("no-referrer", response.Headers.GetValues("Referrer-Policy"));
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        Assert.False((await users.FindByIdAsync(userId))!.EmailConfirmed);
    }

    [Theory]
    [InlineData("unknown-user")]
    [InlineData("not-base64")]
    public async Task SetPassword_FromALinkThatCannotBeRead_SaysTheLinkIsInvalid(string kind)
    {
        var userId = await UnconfirmedUserAsync();
        var anon = factory.CreateClient();

        var response = await anon.PostAsJsonAsync("/api/auth/set-password", new
        {
            userId = kind == "unknown-user" ? Guid.NewGuid().ToString() : userId,
            token = kind == "unknown-user" ? Encode("token") : "%%%",
            password = NewPassword()
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("קישור לא תקין.", (await response.Content.ReadFromJsonAsync<MessageDto>())!.Message);
    }

    /// <summary>אסימון שנקרא אבל אינו נכון (פג תוקף, או של בקשה ישנה) אינו קובע סיסמה ואינו מאמת את המייל.</summary>
    [Fact]
    public async Task SetPassword_WithATokenThatIsNotValid_ChangesNothing()
    {
        var userId = await UnconfirmedUserAsync();
        var anon = factory.CreateClient();

        var response = await anon.PostAsJsonAsync("/api/auth/set-password",
            new { userId, token = Encode("not-the-real-token"), password = NewPassword() });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.NotEmpty((await response.Content.ReadFromJsonAsync<ErrorsDto>())!.Errors);
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        Assert.False((await users.FindByIdAsync(userId))!.EmailConfirmed);
    }

    /// <summary>חמישה ניסיונות שגויים נועלים את החשבון, וגם הסיסמה הנכונה לא נכנסת עד שהנעילה תפוג.</summary>
    [Fact]
    public async Task FiveWrongPasswords_LockTheAccount_EvenAgainstTheRightOne()
    {
        var email = TestHelpers.UniqueEmail("lock");
        var password = NewPassword();
        var anon = factory.CreateClient();
        await TestHelpers.RegisterAndConfirmTeacherAsync(factory, anon, email, password, "מורה");

        for (var i = 0; i < 5; i++)
            await anon.PostAsJsonAsync("/api/auth/login", new { email, password = password + "x" });
        var response = await anon.PostAsJsonAsync("/api/auth/login", new { email, password });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("החשבון נעול. אם מדובר בטעות, יש לפנות לתמיכה.",
            (await response.Content.ReadFromJsonAsync<MessageDto>())!.Message);
    }

    /// <summary>אסימון גישה שעוד בתוקף אינו מספיק כדי לשנות סיסמה לחשבון שכבר אינו קיים.</summary>
    [Fact]
    public async Task ChangePassword_ForAnAccountDeletedWhileSignedIn_IsUnauthorized()
    {
        var email = TestHelpers.UniqueEmail("gone");
        var password = NewPassword();
        var anon = factory.CreateClient();
        using (var scope = factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = new ApplicationUser { UserName = email, Email = email, EmailConfirmed = true };
            Assert.True((await users.CreateAsync(user, password)).Succeeded);
        }
        var client = TestHelpers.AuthorizedClient(factory, await TestHelpers.LoginAsync(anon, email, password));
        using (var scope = factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.True((await users.DeleteAsync((await users.FindByEmailAsync(email))!)).Succeeded);
        }

        var response = await client.PostAsJsonAsync("/api/auth/change-password",
            new { currentPassword = password, newPassword = NewPassword() });

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // ----- עזר -----

    /// <summary>נוצרת בזמן ריצה, כדי שלא תופיע בקוד מחרוזת שנראית כמו סיסמה אמיתית.</summary>
    private static string NewPassword() => string.Join("", "Aa", "7", Guid.NewGuid().ToString("N")[..8]);

    private static string Encode(string token) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));

    private async Task<string> UnconfirmedUserAsync()
    {
        var anon = factory.CreateClient();
        var email = TestHelpers.UniqueEmail("link");
        (await anon.PostAsJsonAsync("/api/auth/register", new { email, password = NewPassword(), fullName = "מורה" }))
            .EnsureSuccessStatusCode();
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        return (await users.FindByEmailAsync(email))!.Id;
    }

    private record ErrorsDto(string[] Errors);
    private record MessageDto(string Message);
}
