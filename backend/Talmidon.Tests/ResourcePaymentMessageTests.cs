using System.Net;
using System.Net.Http.Json;

namespace Talmidon.Tests;

/// <summary>
/// חומרי לימוד, תשלומים והודעות: מה שלא היה בדוק בהם עד כה. קישור לתלמידה שאינה
/// קיימת או בסכֵמה שאינה דף אינטרנט, סינון החיובים והתשלומים לפי תלמידה או הורה,
/// תשלום שאינו קיים, ותקציר ההודעה שברשימת השיחות.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class ResourcePaymentMessageTests(TalmidonWebApplicationFactory factory)
{
    // ===== חומרי לימוד =====

    [Fact]
    public async Task AResourceForAStudentWhoDoesNotExist_IsNotFound()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "resNoStudent");

        var response = await teacher.PostAsJsonAsync($"/api/students/{Guid.NewGuid()}/resources", new
        {
            title = "דף עבודה", url = "https://example.com/sheet", description = (string?)null
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    /// <summary>הקישור מוצג למשפחה כקישור לחיץ, ולכן רק דף אינטרנט: לא ftp, לא קובץ מקומי.</summary>
    [Theory]
    [InlineData("ftp://example.com/sheet.pdf")]
    [InlineData("file:///etc/passwd")]
    public async Task AResourceLinkThatIsNotAWebPage_IsRejected(string url)
    {
        var f = await Family.CreateAsync(factory, "resScheme");

        var response = await f.Teacher.PostAsJsonAsync($"/api/students/{f.StudentId}/resources", new
        {
            title = "קישור", url, description = (string?)null
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Empty((await f.Student.GetFromJsonAsync<List<Row>>("/api/resources/my-resources"))!);
    }

    /// <summary>גם http רגיל מותר: לא כל אתר של משרד החינוך עבר ל-https.</summary>
    [Fact]
    public async Task APlainHttpLink_IsAccepted_AndReachesTheFamily()
    {
        var f = await Family.CreateAsync(factory, "resHttp");

        var response = await f.Teacher.PostAsJsonAsync($"/api/students/{f.StudentId}/resources", new
        {
            title = "תרגול", url = "http://example.com/practice", description = "עמודים 3-4"
        });

        response.EnsureSuccessStatusCode();
        var seen = await f.Parent.GetFromJsonAsync<List<ResourceRow>>("/api/resources/mine");
        Assert.Equal("http://example.com/practice", Assert.Single(seen!).Url);
    }

    [Fact]
    public async Task DeletingAResourceThatDoesNotExist_IsNotFound()
    {
        var f = await Family.CreateAsync(factory, "resMissing");

        var response = await f.Teacher.DeleteAsync($"/api/students/{f.StudentId}/resources/{Guid.NewGuid()}");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // ===== תשלומים =====

    /// <summary>
    /// מסך התשלומים מסנן חיובים פתוחים לפי תלמידה או לפי הורה. שני ילדים של אותו הורה ותלמידה
    /// של הורה אחר — כדי שכל מסנן ישאיר משהו בחוץ.
    /// </summary>
    [Fact]
    public async Task OpenCharges_FilterByStudent_AndByParent()
    {
        var f = await Family.CreateAsync(factory, "payFilter", children: 2);
        var (a, b) = (f.StudentIds[0], f.StudentIds[1]);
        var other = await AddStudentOfAnotherParentAsync(f.Teacher, "payFilterOther");
        var chargeOfA = await ChargedLessonAsync(f, a, -3, 100m);
        var chargeOfB = await ChargedLessonAsync(f, b, -2, 120m);
        var chargeOfOther = await ChargedLessonAsync(f, other, -1, 90m);

        Assert.Equal([chargeOfA, chargeOfB, chargeOfOther], await ChargeIdsAsync(f.Teacher, "/api/payments/open-charges"));
        Assert.Equal([chargeOfB], await ChargeIdsAsync(f.Teacher, $"/api/payments/open-charges?studentId={b}"));
        Assert.Equal([chargeOfA, chargeOfB], await ChargeIdsAsync(f.Teacher, $"/api/payments/open-charges?parentId={f.ParentId}"));
    }

    [Fact]
    public async Task Payments_FilterByParent_AndAnUnknownPaymentIsNotFound()
    {
        var f = await Family.CreateAsync(factory, "payList");
        var lesson = await ChargedLessonAsync(f, f.StudentId, -1, 150m);
        var payment = await f.Teacher.PostAsJsonAsync("/api/payments", new
        {
            parentId = f.ParentId, lessonIds = new[] { lesson }, paidDate = DateOnly.FromDateTime(DateTime.UtcNow),
            method = (string?)null, note = (string?)null
        });
        payment.EnsureSuccessStatusCode();
        var paymentId = (await payment.Content.ReadFromJsonAsync<Row>())!.Id;

        Assert.Equal([paymentId], await IdsAsync(f.Teacher, "/api/payments"));
        Assert.Equal([paymentId], await IdsAsync(f.Teacher, $"/api/payments?parentId={f.ParentId}"));
        Assert.Empty(await IdsAsync(f.Teacher, $"/api/payments?parentId={Guid.NewGuid()}"));
        Assert.Equal([paymentId], await IdsAsync(f.Parent, "/api/payments/mine"));

        Assert.Equal(HttpStatusCode.NotFound, (await f.Teacher.GetAsync($"/api/payments/{Guid.NewGuid()}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await f.Teacher.DeleteAsync($"/api/payments/{Guid.NewGuid()}")).StatusCode);
    }

    // ===== הודעות =====

    /// <summary>
    /// ברשימת השיחות מוצג תקציר של ההודעה האחרונה, עד 200 תווים; ההודעה המלאה נשמרת
    /// ומוצגת כשפותחים את השיחה.
    /// </summary>
    [Fact]
    public async Task ALongMessage_IsShortenedInTheThreadList_AndKeptWhole()
    {
        var f = await Family.CreateAsync(factory, "msgPreview");
        var body = string.Concat(Enumerable.Repeat("אבגדה ", 50)).Trim();

        var opened = await f.Student.PostAsJsonAsync("/api/messages/mine", new
        {
            studentId = (Guid?)null, relatedNoteId = (Guid?)null, subject = "הודעה ארוכה", body
        });
        opened.EnsureSuccessStatusCode();
        var threadId = (await opened.Content.ReadFromJsonAsync<Row>())!.Id;

        var summary = Assert.Single((await f.Teacher.GetFromJsonAsync<List<ThreadRow>>("/api/messages"))!);
        Assert.Equal(body[..200], summary.LastMessagePreview);
        var thread = await f.Teacher.GetFromJsonAsync<ThreadDetailRow>($"/api/messages/{threadId}");
        Assert.Equal(body, Assert.Single(thread!.Messages).Body);
    }

    // ----- עזר -----

    private static async Task<Guid> ChargedLessonAsync(Family f, Guid studentId, int days, decimal amount)
    {
        var lessonId = await f.AddLessonAsync(studentId, TestHelpers.MiddayUtcIn(days));
        (await f.Teacher.PostAsJsonAsync($"/api/lessons/{lessonId}/complete", new
        {
            completed = true, paymentRequired = true, amount, homework = (string?)null
        })).EnsureSuccessStatusCode();
        return lessonId;
    }

    private static async Task<Guid> AddStudentOfAnotherParentAsync(HttpClient teacher, string prefix)
    {
        var parent = await teacher.PostAsJsonAsync("/api/parents", new
        {
            fullName = "הורה אחר", gender = (int?)null, email = TestHelpers.UniqueEmail(prefix), phone = (string?)null
        });
        parent.EnsureSuccessStatusCode();
        var student = await teacher.PostAsJsonAsync("/api/students", new
        {
            fullName = "תלמידה אחרת", gender = (int?)null, gradeLevel = (string?)null, birthDate = (string?)null,
            generalInfo = (string?)null, loginEmail = (string?)null,
            parentIds = new[] { (await parent.Content.ReadFromJsonAsync<Row>())!.Id }
        });
        student.EnsureSuccessStatusCode();
        return (await student.Content.ReadFromJsonAsync<Row>())!.Id;
    }

    private static async Task<List<Guid>> ChargeIdsAsync(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<List<ChargeRow>>(url))!.Select(c => c.LessonId).ToList();

    private static async Task<List<Guid>> IdsAsync(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<List<Row>>(url))!.Select(r => r.Id).ToList();

    private sealed record Row(Guid Id);
    private sealed record ResourceRow(Guid Id, string Url);
    private sealed record ChargeRow(Guid LessonId);
    private sealed record ThreadRow(Guid Id, string LastMessagePreview);
    private sealed record MessageRow(string Body);
    private sealed record ThreadDetailRow(Guid Id, List<MessageRow> Messages);
}
