using System.Net;
using System.Net.Http.Json;

namespace Talmidon.Tests;

/// <summary>
/// הורה או תלמידה שהמורה הסירה ממשיכים להחזיק טוקן גישה תקף עד שיפוג. הטוקן לבדו אינו
/// מספיק: כל פעולה של המשפחה מחפשת את הרשומה במסד, וכשהיא איננה התשובה היא 403 — לא
/// רשימה ריקה שנראית כמו "אין כלום", ולא שגיאת שרת.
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

        (await f.Teacher.DeleteAsync($"/api/parents/{f.ParentId}")).EnsureSuccessStatusCode();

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

        (await f.Teacher.DeleteAsync($"/api/students/{f.StudentId}")).EnsureSuccessStatusCode();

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

    private sealed record IdOnly(Guid Id);
}
