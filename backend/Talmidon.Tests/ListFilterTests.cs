using System.Net.Http.Json;

namespace Talmidon.Tests;

/// <summary>
/// הסינונים שהמסכים שולחים: יומן לפי טווח, תלמידה וסטטוס; הערות לפי תלמידה; ובקשות שינוי
/// לפי סטטוס. כל מסנן נבדק מול נתונים שבהם הוא חייב להשאיר משהו בחוץ.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class ListFilterTests(TalmidonWebApplicationFactory factory)
{
    [Fact]
    public async Task TheTeachersDiary_FiltersByRange_ByStudent_AndByStatus()
    {
        var f = await Family.CreateAsync(factory, "filterDiary", children: 2);
        var (a, b) = (f.StudentIds[0], f.StudentIds[1]);
        var pastOfA = await f.AddLessonAsync(a, TestHelpers.MiddayUtcIn(-2));
        var soonOfB = await f.AddLessonAsync(b, TestHelpers.MiddayUtcIn(2));
        var laterOfA = await f.AddLessonAsync(a, TestHelpers.MiddayUtcIn(6));
        (await f.Teacher.PostAsJsonAsync($"/api/lessons/{pastOfA}/complete", new
        {
            completed = true, paymentRequired = false, amount = 0, homework = (string?)null
        })).EnsureSuccessStatusCode();

        Assert.Equal([pastOfA, laterOfA], await LessonIdsAsync(f.Teacher, $"/api/lessons?studentId={a}"));
        Assert.Equal([pastOfA], await LessonIdsAsync(f.Teacher, "/api/lessons?status=Completed"));
        Assert.Equal([soonOfB, laterOfA], await LessonIdsAsync(f.Teacher, "/api/lessons?status=Scheduled"));

        var from = Uri.EscapeDataString(TestHelpers.MiddayUtcIn(1).ToString("O"));
        var to = Uri.EscapeDataString(TestHelpers.MiddayUtcIn(3).ToString("O"));
        Assert.Equal([soonOfB], await LessonIdsAsync(f.Teacher, $"/api/lessons?from={from}&to={to}"));
        Assert.Equal([soonOfB, laterOfA], await LessonIdsAsync(f.Teacher, $"/api/lessons?from={from}"));
        Assert.Equal([pastOfA, soonOfB], await LessonIdsAsync(f.Teacher, $"/api/lessons?to={to}"));
    }

    [Fact]
    public async Task AParentWithTwoChildren_CanLookAtOneOfThem()
    {
        var f = await Family.CreateAsync(factory, "filterParent", children: 2);
        var (a, b) = (f.StudentIds[0], f.StudentIds[1]);
        var lessonOfA = await f.AddLessonAsync(a, TestHelpers.MiddayUtcIn(2));
        var lessonOfB = await f.AddLessonAsync(b, TestHelpers.MiddayUtcIn(3));
        var noteOfA = await f.AddNoteAsync(a, "הערה לראשון");
        var noteOfB = await f.AddNoteAsync(b, "הערה לשני");

        Assert.Equal([lessonOfA, lessonOfB], await LessonIdsAsync(f.Parent, "/api/lessons/mine"));
        Assert.Equal([lessonOfB], await LessonIdsAsync(f.Parent, $"/api/lessons/mine?studentId={b}"));

        var allNotes = await f.Parent.GetFromJsonAsync<List<Row>>("/api/notes/mine");
        Assert.Equal(new[] { noteOfA, noteOfB }.Order(), allNotes!.Select(n => n.Id).Order());
        var notesOfB = await f.Parent.GetFromJsonAsync<List<Row>>($"/api/notes/mine?studentId={b}");
        Assert.Equal([noteOfB], notesOfB!.Select(n => n.Id));
    }

    [Fact]
    public async Task TheTeachersNotes_FilterByStudent_NewestFirst()
    {
        var f = await Family.CreateAsync(factory, "filterNotes", children: 2);
        var (a, b) = (f.StudentIds[0], f.StudentIds[1]);
        var first = await f.AddNoteAsync(a, "ראשונה");
        await f.AddNoteAsync(b, "של השני");
        var second = await f.AddNoteAsync(a, "שנייה");

        var notes = await f.Teacher.GetFromJsonAsync<List<Row>>($"/api/notes?studentId={a}");

        Assert.Equal([second, first], notes!.Select(n => n.Id));
        Assert.Equal(3, (await f.Teacher.GetFromJsonAsync<List<Row>>("/api/notes"))!.Count);
    }

    /// <summary>ברירת המחדל היא הממתינות; בקשה שנדחתה נמצאת רק כשמבקשים את הנדחות.</summary>
    [Fact]
    public async Task ChangeRequests_ArePendingByDefault_AndAnsweredOnesAreAskedFor()
    {
        var f = await Family.CreateAsync(factory, "filterRequests");
        var rejected = await RequestCancelAsync(f, await f.AddLessonAsync(f.StudentId, TestHelpers.MiddayUtcIn(2)));
        var pending = await RequestCancelAsync(f, await f.AddLessonAsync(f.StudentId, TestHelpers.MiddayUtcIn(4)));
        (await f.Teacher.PostAsync($"/api/lessons/change-requests/{rejected}/reject", null)).EnsureSuccessStatusCode();

        Assert.Equal([pending], await LessonIdsAsync(f.Teacher, "/api/lessons/change-requests"));
        Assert.Equal([rejected], await LessonIdsAsync(f.Teacher, "/api/lessons/change-requests?status=Rejected"));
        Assert.Empty(await LessonIdsAsync(f.Teacher, "/api/lessons/change-requests?status=Approved"));
    }

    private static async Task<Guid> RequestCancelAsync(Family f, Guid lessonId)
    {
        var response = await f.Parent.PostAsJsonAsync($"/api/lessons/{lessonId}/change-requests", new
        {
            type = 0, reason = "מחלה"
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<Row>())!.Id;
    }

    private static async Task<List<Guid>> LessonIdsAsync(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<List<Row>>(url))!.Select(r => r.Id).ToList();

    private sealed record Row(Guid Id);
}
