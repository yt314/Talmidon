using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;

namespace Talmidon.Tests;

/// <summary>
/// בקשות שאי אפשר למלא: מזהים שאינם קיימים, מועדים הפוכים, ותמונה ריקה או גדולה מדי.
/// כל אחת מקבלת תשובה ברורה (404 או 400) ואינה משאירה דבר במסד.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class RequestEdgeTests(TalmidonWebApplicationFactory factory)
{
    // ===== הערות =====

    [Fact]
    public async Task ANoteForAStudentWhoDoesNotExist_IsNotFound()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edgeNote");

        var response = await teacher.PostAsJsonAsync("/api/notes", new
        {
            studentId = Guid.NewGuid(), lessonId = (Guid?)null, content = "הערה",
            visibleToStudent = false, visibleToParent = false
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Empty((await teacher.GetFromJsonAsync<List<Row>>("/api/notes"))!);
    }

    [Fact]
    public async Task EditingOrDeletingANoteThatDoesNotExist_IsNotFound()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edgeNoteId");
        var id = Guid.NewGuid();

        var update = await teacher.PutAsJsonAsync($"/api/notes/{id}", new
        {
            content = "עדכון", visibleToStudent = false, visibleToParent = false
        });

        Assert.Equal(HttpStatusCode.NotFound, update.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await teacher.DeleteAsync($"/api/notes/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await teacher.GetAsync($"/api/notes/{id}")).StatusCode);
    }

    [Fact]
    public async Task ADeletedNote_DisappearsForTheFamilyToo()
    {
        var f = await Family.CreateAsync(factory, "edgeNoteGone");
        var noteId = await f.AddNoteAsync(f.StudentId, "תימחק");

        Assert.Equal(HttpStatusCode.NoContent, (await f.Teacher.DeleteAsync($"/api/notes/{noteId}")).StatusCode);

        Assert.Empty((await f.Parent.GetFromJsonAsync<List<Row>>("/api/notes/mine"))!);
        Assert.Empty((await f.Student.GetFromJsonAsync<List<Row>>("/api/notes/my-notes"))!);
    }

    // ===== בקשות של המשפחה =====

    [Fact]
    public async Task ALessonRequestThatEndsBeforeItStarts_IsRejected_FromAParentAndFromAStudent()
    {
        var f = await Family.CreateAsync(factory, "edgeTimes");
        var start = TestHelpers.MiddayUtcIn(3);

        var byParent = await f.Parent.PostAsJsonAsync("/api/lessons/requests", new
        {
            studentId = f.StudentId, startTime = start, endTime = start
        });
        var byStudent = await f.Student.PostAsJsonAsync("/api/lessons/my-requests", new
        {
            startTime = start, endTime = start.AddMinutes(-45)
        });

        Assert.Equal(HttpStatusCode.BadRequest, byParent.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, byStudent.StatusCode);
        Assert.Empty((await f.Teacher.GetFromJsonAsync<List<Row>>("/api/lessons"))!);
    }

    /// <summary>בקשת שינוי מועד חייבת מועד חדש שלם ותקין; בלעדיו אין למורה מה לאשר.</summary>
    [Theory]
    [InlineData(false, true, 45)]
    [InlineData(true, false, 45)]
    [InlineData(true, true, 0)]
    [InlineData(true, true, -30)]
    public async Task ARescheduleRequest_WithoutAValidNewTime_IsRejected(bool hasStart, bool hasEnd, int minutes)
    {
        var f = await Family.CreateAsync(factory, "edgeResched");
        var lessonId = await f.AddLessonAsync(f.StudentId, TestHelpers.MiddayUtcIn(2));
        var proposed = TestHelpers.MiddayUtcIn(5);

        var response = await f.Parent.PostAsJsonAsync($"/api/lessons/{lessonId}/change-requests", new
        {
            type = 1,
            proposedStartTime = hasStart ? proposed : (DateTimeOffset?)null,
            proposedEndTime = hasEnd ? proposed.AddMinutes(minutes) : (DateTimeOffset?)null,
            reason = "טיול"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty((await f.Parent.GetFromJsonAsync<List<Row>>("/api/lessons/my-change-requests"))!);
    }

    [Fact]
    public async Task AChangeRequestForALessonThatDoesNotExist_IsNotFound()
    {
        var f = await Family.CreateAsync(factory, "edgeNoLesson");

        var response = await f.Parent.PostAsJsonAsync($"/api/lessons/{Guid.NewGuid()}/change-requests", new
        {
            type = 0, reason = "מחלה"
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Theory]
    [InlineData("approve")]
    [InlineData("reject")]
    public async Task AnsweringAChangeRequestThatDoesNotExist_IsNotFound(string answer)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edgeNoRequest");

        var response = await teacher.PostAsync($"/api/lessons/change-requests/{Guid.NewGuid()}/{answer}", null);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ===== פרופיל המורה =====

    /// <summary>
    /// המסכים הישנים שולחים עדכון פרופיל בלי השדה "מקבלת תלמידים". עדכון כזה אינו פותח
    /// מחדש מורה שסגרה את ההרשמה.
    /// </summary>
    [Fact]
    public async Task AProfileUpdateThatDoesNotMentionAcceptingStudents_LeavesItAsItWas()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edgeAccepting");
        (await teacher.PutAsJsonAsync("/api/teachers/me", Profile(acceptingStudents: false))).EnsureSuccessStatusCode();

        (await teacher.PutAsJsonAsync("/api/teachers/me", Profile(acceptingStudents: null))).EnsureSuccessStatusCode();

        var profile = await teacher.GetFromJsonAsync<ProfileRow>("/api/teachers/me");
        Assert.False(profile!.AcceptingStudents);
        Assert.Equal("ביוגרפיה", profile.Bio);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1024 * 1024 + 1)]
    public async Task APhotoThatIsEmptyOrTooLarge_IsRejected(int size)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "edgePhoto");
        var file = new ByteArrayContent(new byte[size]);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");

        var response = await teacher.PostAsync("/api/teachers/me/photo",
            new MultipartFormDataContent { { file, "file", "photo.png" } });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null((await teacher.GetFromJsonAsync<ProfileRow>("/api/teachers/me"))!.PhotoVersion);
    }

    private static object Profile(bool? acceptingStudents) => new
    {
        phone = "0500000000", contactEmail = (string?)null, city = (string?)null, neighborhood = (string?)null,
        bio = "ביוגרפיה", defaultPricePerLesson = 140m, pricePer45Minutes = (decimal?)null,
        pricePer30Minutes = (decimal?)null, defaultDurationMinutes = 60, rulesText = (string?)null,
        isPublic = true, acceptingStudents
    };

    private sealed record Row(Guid Id);
    private sealed record ProfileRow(string? Bio, bool AcceptingStudents, int? PhotoVersion);
}
