using System.Net;
using System.Net.Http.Json;

namespace Talmidon.Tests;

/// <summary>
/// הורה או תלמידה שהמורה הסירה ממשיכים להחזיק טוקן גישה תקף עד שיפוג. הטוקן לבדו אינו
/// מספיק: כל פעולה של המשפחה (יומן, הערות, הודעות, חומרי לימוד ותשלומים) מחפשת את
/// הרשומה במסד, וכשהיא איננה התשובה היא 403 — לא רשימה ריקה שנראית כמו "אין כלום",
/// ולא שגיאת שרת.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class RemovedFamilyMemberTests(TalmidonWebApplicationFactory factory)
{
    [Fact]
    public async Task AParentTheTeacherRemoved_CanNoLongerReadOrAskAnything()
    {
        var f = await Family.CreateAsync(factory, "goneParent");
        var start = TestHelpers.MiddayUtcIn(3);
        var lessonId = await f.AddLessonAsync(f.StudentId, start);
        var threadId = await StartThreadAsync(f.Parent, f.StudentId);

        (await f.Teacher.DeleteAsync($"/api/parents/{f.ParentId}")).EnsureSuccessStatusCode();

        foreach (var url in FamilyReads($"/api/messages/mine/{threadId}").Concat(
            ["/api/resources/mine", "/api/payments/mine", "/api/payments/mine/open-charges"]))
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Parent.GetAsync(url)).StatusCode);
        await AssertCannotWriteAsync(f.Parent, threadId, f.StudentId);

        Assert.Equal(HttpStatusCode.Forbidden, (await f.Parent.GetAsync("/api/notes/mine")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Parent.GetAsync("/api/lessons/mine")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Parent.GetAsync("/api/lessons/my-change-requests")).StatusCode);

        var lesson = await f.Parent.PostAsJsonAsync("/api/lessons/requests", new
        {
            studentId = f.StudentId, startTime = start.AddDays(1), endTime = start.AddDays(1).AddMinutes(45)
        });
        Assert.Equal(HttpStatusCode.Forbidden, lesson.StatusCode);

        var cancel = await f.Parent.PostAsJsonAsync($"/api/lessons/{lessonId}/change-requests", new { type = 0 });
        Assert.Equal(HttpStatusCode.Forbidden, cancel.StatusCode);
        Assert.Empty((await f.Teacher.GetFromJsonAsync<List<IdOnly>>("/api/lessons/change-requests"))!);
    }

    [Fact]
    public async Task AStudentTheTeacherRemoved_CanNoLongerReadOrAskAnything()
    {
        var f = await Family.CreateAsync(factory, "goneStudent");
        await f.AddNoteAsync(f.StudentId, "הערה לפני ההסרה");
        var threadId = await StartThreadAsync(f.Student, studentId: null);

        (await f.Teacher.DeleteAsync($"/api/students/{f.StudentId}")).EnsureSuccessStatusCode();

        foreach (var url in FamilyReads($"/api/messages/mine/{threadId}").Append("/api/resources/my-resources"))
            Assert.Equal(HttpStatusCode.Forbidden, (await f.Student.GetAsync(url)).StatusCode);
        await AssertCannotWriteAsync(f.Student, threadId, studentId: null);

        Assert.Equal(HttpStatusCode.Forbidden, (await f.Student.GetAsync("/api/notes/my-notes")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Student.GetAsync("/api/lessons/my-schedule")).StatusCode);

        var start = TestHelpers.MiddayUtcIn(4);
        var request = await f.Student.PostAsJsonAsync("/api/lessons/my-requests", new
        {
            startTime = start, endTime = start.AddMinutes(45)
        });
        Assert.Equal(HttpStatusCode.Forbidden, request.StatusCode);
        Assert.Empty((await f.Teacher.GetFromJsonAsync<List<IdOnly>>("/api/lessons"))!);
    }

    // ----- עזר -----

    private static IEnumerable<string> FamilyReads(string thread) =>
        ["/api/messages/mine", "/api/messages/mine/unread-count", thread];

    /// <summary>לא שיחה חדשה ולא תשובה בשיחה שכבר נפתחה.</summary>
    private static async Task AssertCannotWriteAsync(HttpClient client, Guid threadId, Guid? studentId)
    {
        var start = await client.PostAsJsonAsync("/api/messages/mine", new
        {
            studentId, relatedNoteId = (Guid?)null, subject = "עוד שאלה", body = "אחרי ההסרה"
        });
        var reply = await client.PostAsJsonAsync($"/api/messages/mine/{threadId}/reply", new { body = "אחרי ההסרה" });

        Assert.Equal(HttpStatusCode.Forbidden, start.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, reply.StatusCode);
    }

    private static async Task<Guid> StartThreadAsync(HttpClient client, Guid? studentId)
    {
        var response = await client.PostAsJsonAsync("/api/messages/mine", new
        {
            studentId, relatedNoteId = (Guid?)null, subject = "שאלה", body = "לפני ההסרה"
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdOnly>())!.Id;
    }

    private sealed record IdOnly(Guid Id);
}
