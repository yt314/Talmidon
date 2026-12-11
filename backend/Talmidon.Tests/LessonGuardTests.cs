using System.Net;
using System.Net.Http.Json;
using Talmidon.Domain.Enums;

namespace Talmidon.Tests;

/// <summary>
/// השומרים של פעולות המורה על שיעור: שעות שאינן הגיוניות, שיעור או תלמיד שאינם קיימים,
/// ופעולה על שיעור שהסטטוס שלו כבר אינו מאפשר אותה. כל אחד מהם הוא בקשה שמגיעה בפועל —
/// טופס שמולא הפוך, לשונית ישנה בדפדפן, לחיצה כפולה — והתשובה צריכה להיות שגיאה ברורה,
/// לא שיעור שבור ביומן.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class LessonGuardTests(TalmidonWebApplicationFactory factory)
{
    private const string InvalidTimes = "שעת הסיום חייבת להיות אחרי שעת ההתחלה.";

    [Theory]
    [InlineData(0)]
    [InlineData(-30)]
    public async Task Create_WithAnEndThatIsNotAfterTheStart_IsRejected(int minutes)
    {
        var (teacher, studentId) = await TeacherWithStudentAsync();
        var start = TestHelpers.MiddayUtcIn(2);

        var response = await teacher.PostAsJsonAsync("/api/lessons",
            new { studentId, startTime = start, endTime = start.AddMinutes(minutes) });

        await AssertMessage(response, HttpStatusCode.BadRequest, InvalidTimes);
        Assert.Empty((await teacher.GetFromJsonAsync<LessonDto[]>("/api/lessons"))!);
    }

    [Fact]
    public async Task Create_ForAStudentWhoDoesNotExist_IsNotFound()
    {
        var (teacher, _) = await TeacherWithStudentAsync();
        var start = TestHelpers.MiddayUtcIn(2);

        var response = await teacher.PostAsJsonAsync("/api/lessons",
            new { studentId = Guid.NewGuid(), startTime = start, endTime = start.AddMinutes(45) });

        await AssertMessage(response, HttpStatusCode.NotFound, "תלמיד לא נמצא.");
    }

    [Fact]
    public async Task Update_WithAnEndBeforeTheStart_LeavesTheLessonAsItWas()
    {
        var (teacher, studentId) = await TeacherWithStudentAsync();
        var lesson = await ScheduleAsync(teacher, studentId);

        var response = await teacher.PutAsJsonAsync($"/api/lessons/{lesson.Id}",
            new { startTime = lesson.StartTime.AddHours(2), endTime = lesson.StartTime.AddHours(1) });

        await AssertMessage(response, HttpStatusCode.BadRequest, InvalidTimes);
        var after = await teacher.GetFromJsonAsync<LessonDto>($"/api/lessons/{lesson.Id}");
        Assert.Equal(lesson.StartTime, after!.StartTime, TimeSpan.FromMilliseconds(1));
    }

    /// <summary>שיעור שנמחק בלשונית אחרת, או מזהה של מורה אחרת: כל פעולה עליו מחזירה 404.</summary>
    [Theory]
    [InlineData("PUT", "")]
    [InlineData("DELETE", "")]
    [InlineData("POST", "/complete")]
    [InlineData("POST", "/no-show")]
    [InlineData("POST", "/approve")]
    [InlineData("POST", "/decline")]
    public async Task AnyActionOnALessonThatDoesNotExist_IsNotFound(string method, string action)
    {
        var (teacher, _) = await TeacherWithStudentAsync();
        var start = TestHelpers.MiddayUtcIn(2);
        var request = new HttpRequestMessage(new HttpMethod(method), $"/api/lessons/{Guid.NewGuid()}{action}")
        {
            Content = JsonContent.Create(action switch
            {
                "" => (object)new { startTime = start, endTime = start.AddMinutes(45) },
                "/complete" => Completion(completed: true),
                _ => new { }
            })
        };

        var response = await teacher.SendAsync(request);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Completing_WithAChargeButNoAmount_IsRejected_AndTheLessonStaysScheduled()
    {
        var (teacher, studentId) = await TeacherWithStudentAsync();
        var lesson = await ScheduleAsync(teacher, studentId);

        var response = await teacher.PostAsJsonAsync($"/api/lessons/{lesson.Id}/complete",
            Completion(completed: true, paymentRequired: true, amount: 0));

        await AssertMessage(response, HttpStatusCode.BadRequest, "יש להזין סכום חיוב.");
        Assert.Equal(LessonStatus.Scheduled, (await GetAsync(teacher, lesson.Id)).Status);
    }

    /// <summary>"לא התקיים" בטופס הסיום מבטל את השיעור, ושום חיוב שמולא בטופס אינו נשאר עליו.</summary>
    [Fact]
    public async Task CompletingAsNotHeld_CancelsTheLesson_WithoutACharge()
    {
        var (teacher, studentId) = await TeacherWithStudentAsync();
        var lesson = await ScheduleAsync(teacher, studentId);

        var response = await teacher.PostAsJsonAsync($"/api/lessons/{lesson.Id}/complete",
            Completion(completed: false, paymentRequired: true, amount: 120));

        response.EnsureSuccessStatusCode();
        var cancelled = await GetAsync(teacher, lesson.Id);
        Assert.Equal(LessonStatus.Cancelled, cancelled.Status);
        Assert.False(cancelled.PaymentRequired);
        Assert.Equal(0, cancelled.Amount);
    }

    [Fact]
    public async Task NoShow_OnALessonThatWasAlreadyCompleted_IsAConflict()
    {
        var (teacher, studentId) = await TeacherWithStudentAsync();
        var lesson = await ScheduleAsync(teacher, studentId);
        (await teacher.PostAsJsonAsync($"/api/lessons/{lesson.Id}/complete",
            Completion(completed: true, paymentRequired: true, amount: 150))).EnsureSuccessStatusCode();

        var response = await teacher.PostAsync($"/api/lessons/{lesson.Id}/no-show", null);

        await AssertMessage(response, HttpStatusCode.Conflict, "ניתן לסמן \"לא הגיע\" רק לשיעור מתוזמן.");
        var after = await GetAsync(teacher, lesson.Id);
        Assert.Equal(LessonStatus.Completed, after.Status);
        Assert.Equal(150, after.Amount);
    }

    /// <summary>אישור ודחייה הם תשובה לבקשה. שיעור שהמורה עצמה קבעה אינו בקשה, ואין מה לאשר בו.</summary>
    [Theory]
    [InlineData("approve", "ניתן לאשר רק בקשת שיעור ממתינה.")]
    [InlineData("decline", "ניתן לדחות רק בקשת שיעור ממתינה.")]
    public async Task AnsweringALessonThatIsNotARequest_IsAConflict(string action, string message)
    {
        var (teacher, studentId) = await TeacherWithStudentAsync();
        var lesson = await ScheduleAsync(teacher, studentId);

        var response = await teacher.PostAsync($"/api/lessons/{lesson.Id}/{action}", null);

        await AssertMessage(response, HttpStatusCode.Conflict, message);
        Assert.Equal(LessonStatus.Scheduled, (await GetAsync(teacher, lesson.Id)).Status);
    }

    // ----- עזר -----

    private async Task<(HttpClient Teacher, Guid StudentId)> TeacherWithStudentAsync()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "guard");
        var response = await teacher.PostAsJsonAsync("/api/students", new { fullName = "תלמידה לבדיקה" });
        response.EnsureSuccessStatusCode();
        var student = await response.Content.ReadFromJsonAsync<IdDto>();
        return (teacher, student!.Id);
    }

    private static async Task<LessonDto> ScheduleAsync(HttpClient teacher, Guid studentId)
    {
        var start = TestHelpers.MiddayUtcIn(2);
        var response = await teacher.PostAsJsonAsync("/api/lessons",
            new { studentId, startTime = start, endTime = start.AddMinutes(45) });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<LessonDto>())!;
    }

    private static async Task<LessonDto> GetAsync(HttpClient teacher, Guid id) =>
        (await teacher.GetFromJsonAsync<LessonDto>($"/api/lessons/{id}"))!;

    private static object Completion(bool completed, bool paymentRequired = false, decimal amount = 0) => new
    {
        completed,
        paymentRequired,
        amount,
        homework = (string?)null,
        noteContent = (string?)null,
        noteVisibleToStudent = false,
        noteVisibleToParent = false
    };

    private static async Task AssertMessage(HttpResponseMessage response, HttpStatusCode status, string message)
    {
        Assert.Equal(status, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<MessageDto>();
        Assert.Equal(message, body!.Message);
    }

    private record IdDto(Guid Id);
    private record MessageDto(string Message);
    private record LessonDto(
        Guid Id, DateTimeOffset StartTime, DateTimeOffset EndTime, LessonStatus Status, bool PaymentRequired, decimal Amount);
}
