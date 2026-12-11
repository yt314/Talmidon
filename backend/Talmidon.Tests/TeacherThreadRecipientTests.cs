using System.Net;
using System.Net.Http.Json;
using Talmidon.Domain.Enums;

namespace Talmidon.Tests;

/// <summary>
/// למי מגיעה שיחה שהמורה פותחת. המורה בוחרת נמען מרשימה, אבל הבקשה עצמה יכולה לשאת
/// כל מזהה — ולכן השרת בודק שההורה קיים ושהוא באמת הורה של התלמידה, ולא שולח הודעה
/// על ילדה אחת להורה של ילדה אחרת.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class TeacherThreadRecipientTests(TalmidonWebApplicationFactory factory)
{
    private const string NoOneToSendTo = "אין למי לשלוח: לתלמידה אין חשבון ואין הורה מקושר.";

    [Fact]
    public async Task AThreadAboutAStudentWhoDoesNotExist_IsNotFound()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");

        var response = await teacher.PostAsJsonAsync("/api/messages", Start(Guid.NewGuid()));

        await AssertMessage(response, HttpStatusCode.NotFound, "תלמידה לא נמצאה.");
    }

    /// <summary>תלמידה בלי חשבון אינה יכולה לקרוא הודעה, גם כשיש לה הורה שיכול.</summary>
    [Fact]
    public async Task WritingToAStudentWithoutAnAccount_IsRejected_EvenWithAParentLinked()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var parentId = await AddParentAsync(teacher, "הורה");
        var studentId = await AddStudentAsync(teacher, [parentId]);

        var response = await teacher.PostAsJsonAsync("/api/messages",
            Start(studentId, MessageAuthor.Student));

        await AssertMessage(response, HttpStatusCode.BadRequest, NoOneToSendTo);
    }

    [Fact]
    public async Task WritingToAParent_WithoutSayingWhich_IsRejected()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var parentId = await AddParentAsync(teacher, "הורה");
        var studentId = await AddStudentAsync(teacher, [parentId]);

        var response = await teacher.PostAsJsonAsync("/api/messages",
            Start(studentId, MessageAuthor.Parent));

        await AssertMessage(response, HttpStatusCode.BadRequest, NoOneToSendTo);
    }

    [Fact]
    public async Task WritingToAParentWhoDoesNotExist_IsRejected()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var studentId = await AddStudentAsync(teacher, [await AddParentAsync(teacher, "הורה")]);

        var response = await teacher.PostAsJsonAsync("/api/messages",
            Start(studentId, MessageAuthor.Parent, Guid.NewGuid()));

        await AssertMessage(response, HttpStatusCode.BadRequest, NoOneToSendTo);
    }

    /// <summary>הורה של תלמידה אחרת אצל אותה מורה קיים במערכת, אבל אינו נמען לשיחה על הילדה הזו.</summary>
    [Fact]
    public async Task WritingAboutOneChild_ToTheParentOfAnother_IsRejected()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var ownParent = await AddParentAsync(teacher, "הורה של התלמידה");
        var otherParent = await AddParentAsync(teacher, "הורה של תלמידה אחרת");
        var studentId = await AddStudentAsync(teacher, [ownParent]);
        await AddStudentAsync(teacher, [otherParent]);

        var response = await teacher.PostAsJsonAsync("/api/messages",
            Start(studentId, MessageAuthor.Parent, otherParent));

        await AssertMessage(response, HttpStatusCode.BadRequest, NoOneToSendTo);
        var inbox = await teacher.GetFromJsonAsync<ThreadDto[]>("/api/messages");
        Assert.Empty(inbox!);
    }

    [Fact]
    public async Task WritingToALinkedParent_ReachesThatParent()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var first = await AddParentAsync(teacher, "אבא");
        var second = await AddParentAsync(teacher, "תמר");
        var studentId = await AddStudentAsync(teacher, [first, second]);

        var response = await teacher.PostAsJsonAsync("/api/messages",
            Start(studentId, MessageAuthor.Parent, second));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var thread = await response.Content.ReadFromJsonAsync<ThreadDto>();
        Assert.Equal(MessageAuthor.Parent, thread!.CounterpartRole);
        Assert.Equal("תמר", thread.CounterpartName);
    }

    /// <summary>בלי בחירה ובלי חשבון לתלמידה, השיחה הולכת להורה הראשון לפי שם — תמיד אותו אחד.</summary>
    [Fact]
    public async Task WithoutAChoice_AndNoStudentAccount_ItGoesToTheFirstParentByName()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var later = await AddParentAsync(teacher, "תמר");
        var earlier = await AddParentAsync(teacher, "אבא");
        var studentId = await AddStudentAsync(teacher, [later, earlier]);

        var response = await teacher.PostAsJsonAsync("/api/messages", Start(studentId));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var thread = await response.Content.ReadFromJsonAsync<ThreadDto>();
        Assert.Equal(MessageAuthor.Parent, thread!.CounterpartRole);
        Assert.Equal("אבא", thread.CounterpartName);
    }

    /// <summary>שיחה שאינה קיימת (או של מורה אחרת): קריאה, תשובה, סגירה ופתיחה מחדש מחזירות 404.</summary>
    [Theory]
    [InlineData("GET", "")]
    [InlineData("POST", "/reply")]
    [InlineData("POST", "/close")]
    [InlineData("POST", "/reopen")]
    public async Task AnyActionOnAThreadThatDoesNotExist_IsNotFound(string method, string action)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "rcpt");
        var request = new HttpRequestMessage(new HttpMethod(method), $"/api/messages/{Guid.NewGuid()}{action}");
        if (action == "/reply") request.Content = JsonContent.Create(new { body = "שלום" });

        var response = await teacher.SendAsync(request);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ----- עזר -----

    private static object Start(Guid studentId, MessageAuthor? role = null, Guid? counterpartId = null) => new
    {
        studentId,
        counterpartRole = role,
        counterpartId,
        subject = "שיעורי הבית",
        body = "רציתי לעדכן על ההתקדמות."
    };

    private static async Task<Guid> AddParentAsync(HttpClient teacher, string name)
    {
        var response = await teacher.PostAsJsonAsync("/api/parents", new
        {
            fullName = name,
            email = TestHelpers.UniqueEmail("rcptParent")
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdDto>())!.Id;
    }

    private static async Task<Guid> AddStudentAsync(HttpClient teacher, Guid[] parentIds)
    {
        var response = await teacher.PostAsJsonAsync("/api/students", new
        {
            fullName = "תלמידה בלי חשבון",
            loginEmail = (string?)null,
            parentIds
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdDto>())!.Id;
    }

    private static async Task AssertMessage(HttpResponseMessage response, HttpStatusCode status, string message)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<MessageDto>();
        Assert.Equal(message, body!.Message);
    }

    private record IdDto(Guid Id);
    private record MessageDto(string Message);
    private record ThreadDto(Guid Id, MessageAuthor CounterpartRole, string CounterpartName);
}
