using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Infrastructure.Identity;

namespace Talmidon.Tests;

/// <summary>
/// מקרי הקצה של ניהול תלמידות: מייל כניסה שכבר תפוס, מזהים שאינם קיימים, ותלמידה
/// שחשבון הכניסה שלה נעלם. הדרישה בכולם זהה — תשובה ברורה, ושום חצי-רשומה במסד.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class StudentEdgeTests(TalmidonWebApplicationFactory factory)
{
    /// <summary>
    /// יצירת החשבון והתלמידה הן פעולה אחת. כשהמייל תפוס, החשבון לא נוצר — וגם התלמידה
    /// לא, כדי שלא תישאר ברשימה תלמידה בלי הכניסה שהמורה ביקשה לה.
    /// </summary>
    [Fact]
    public async Task ALoginEmailThatIsTaken_RejectsTheStudent_AndCreatesNothing()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edge");
        var email = TestHelpers.UniqueEmail("edgeTaken");
        (await teacher.PostAsJsonAsync("/api/students", new { fullName = "הראשונה", loginEmail = email }))
            .EnsureSuccessStatusCode();

        var response = await teacher.PostAsJsonAsync("/api/students", new { fullName = "השנייה", loginEmail = email });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<ErrorsDto>();
        Assert.NotEmpty(body!.Errors);
        var students = await teacher.GetFromJsonAsync<StudentDto[]>("/api/students");
        Assert.Equal(["הראשונה"], students!.Select(s => s.FullName));
    }

    [Theory]
    [InlineData("PUT", "")]
    [InlineData("DELETE", "")]
    [InlineData("POST", "/resend-invitation")]
    public async Task AnyActionOnAStudentWhoDoesNotExist_IsNotFound(string method, string action)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edge");
        var request = new HttpRequestMessage(new HttpMethod(method), $"/api/students/{Guid.NewGuid()}{action}");
        if (method == "PUT") request.Content = JsonContent.Create(new { fullName = "שם", isActive = true });

        var response = await teacher.SendAsync(request);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task AStudentWithoutASignIn_IsDeletedOnItsOwn()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edge");
        var studentId = await AddStudentAsync(teacher, loginEmail: null);

        var response = await teacher.DeleteAsync($"/api/students/{studentId}");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await teacher.GetAsync($"/api/students/{studentId}")).StatusCode);
    }

    /// <summary>
    /// חשבון שנמחק מבחוץ (בידי מנהל, למשל) משאיר תלמידה בלי כניסה, לא תלמידה שבורה:
    /// הקישור לחשבון מתאפס, והבקשה לשלוח הזמנה מקבלת את אותה תשובה כמו לתלמידה שמעולם
    /// לא הייתה לה כניסה.
    /// </summary>
    [Fact]
    public async Task ResendingTheInvitation_AfterTheSignInWasDeleted_SaysThereIsNoSignIn()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edge");
        var email = TestHelpers.UniqueEmail("edgeGone");
        var studentId = await AddStudentAsync(teacher, email);
        using (var scope = factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = await users.FindByEmailAsync(email);
            Assert.True((await users.DeleteAsync(user!)).Succeeded);
        }

        var response = await teacher.PostAsync($"/api/students/{studentId}/resend-invitation", null);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<MessageDto>();
        Assert.Equal("לתלמיד/ה אין כניסה משלו/ה, ולכן אין הזמנה לשלוח.", body!.Message);
        Assert.Equal(HttpStatusCode.OK, (await teacher.GetAsync($"/api/students/{studentId}")).StatusCode);
    }

    [Fact]
    public async Task LinkingAParent_WhenEitherSideDoesNotExist_IsNotFound()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edge");
        var studentId = await AddStudentAsync(teacher, loginEmail: null);
        var parent = await teacher.PostAsJsonAsync("/api/parents",
            new { fullName = "הורה", email = TestHelpers.UniqueEmail("edgeParent") });
        parent.EnsureSuccessStatusCode();
        var parentId = (await parent.Content.ReadFromJsonAsync<IdDto>())!.Id;

        var unknownParent = await teacher.PostAsync($"/api/students/{studentId}/parents/{Guid.NewGuid()}", null);
        var unknownStudent = await teacher.PostAsync($"/api/students/{Guid.NewGuid()}/parents/{parentId}", null);

        Assert.Equal(HttpStatusCode.NotFound, unknownParent.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, unknownStudent.StatusCode);
    }

    private static async Task<Guid> AddStudentAsync(HttpClient teacher, string? loginEmail)
    {
        var response = await teacher.PostAsJsonAsync("/api/students", new { fullName = "תלמידה", loginEmail });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdDto>())!.Id;
    }

    private record IdDto(Guid Id);
    private record StudentDto(Guid Id, string FullName);
    private record ErrorsDto(string[] Errors);
    private record MessageDto(string Message);
}
