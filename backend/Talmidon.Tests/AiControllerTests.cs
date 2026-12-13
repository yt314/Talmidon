using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Infrastructure.Ai;

namespace Talmidon.Tests;

/// <summary>
/// בונה מערכי השיעור, מצד השרת: מה המסך יודע על זמינותו, מה נשלח לספק, ומה חוזר למורה
/// כשהספק הצליח, נכשל או אינו מוגדר. הספק עצמו מוחלף בכפיל, כדי שהבדיקה תבדוק את
/// הבקר ולא את הרשת.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class AiControllerTests(TalmidonWebApplicationFactory factory) : IAsyncDisposable
{
    private readonly List<WebApplicationFactory<Program>> _hosts = [];

    public async ValueTask DisposeAsync()
    {
        foreach (var host in _hosts) await host.DisposeAsync();
    }

    [Fact]
    public async Task Availability_SaysWhetherThePlannerIsSetUp_AndWhoRunsIt()
    {
        var on = await TeacherClientAsync(new FakePlanner(configured: true, provider: "Claude"));
        var off = await TeacherClientAsync(new FakePlanner(configured: false, provider: "None"));

        Assert.Equal(new Availability(true, "Claude"), await on.Client.GetFromJsonAsync<Availability>("/api/ai/availability"));
        Assert.Equal(new Availability(false, "None"), await off.Client.GetFromJsonAsync<Availability>("/api/ai/availability"));
    }

    /// <summary>בלי ספק מוגדר אין למי לפנות: 503 עם הסבר, והספק אינו נקרא כלל.</summary>
    [Fact]
    public async Task APlanRequest_WhenNoProviderIsSetUp_IsUnavailable()
    {
        var planner = new FakePlanner(configured: false);
        var (client, _) = await TeacherClientAsync(planner);

        var response = await client.PostAsJsonAsync("/api/ai/lesson-plan", ValidRequest());

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("בניית מערכי שיעור אינה מוגדרת בשרת.", (await response.Content.ReadFromJsonAsync<Failure>())!.Message);
        Assert.Null(planner.LastRequest);
    }

    /// <summary>
    /// הספק מקבל שדות נקיים: רווחים בקצוות יורדים, ושכבה או הערות ריקות אינן נשלחות
    /// כטקסט ריק, כדי שההנחיה למודל לא תכיל "שכבה: " בלי כלום אחריה.
    /// </summary>
    [Fact]
    public async Task APlanRequest_ReachesTheProviderTrimmed_WithBlankOptionalFieldsLeftOut()
    {
        var planner = new FakePlanner(result: new LessonPlanResult(true, "מערך", null));
        var (client, _) = await TeacherClientAsync(planner);

        (await client.PostAsJsonAsync("/api/ai/lesson-plan", new
        {
            subject = "  מתמטיקה ", topic = " שברים  ", durationMinutes = 45, gradeLevel = "   ", notes = ""
        })).EnsureSuccessStatusCode();
        Assert.Equal(new LessonPlanRequest("מתמטיקה", "שברים", 45, null, null), planner.LastRequest);

        (await client.PostAsJsonAsync("/api/ai/lesson-plan", new
        {
            subject = "מתמטיקה", topic = "שברים", durationMinutes = 60, gradeLevel = " ה' ", notes = " כיתה מתקשה "
        })).EnsureSuccessStatusCode();
        Assert.Equal(new LessonPlanRequest("מתמטיקה", "שברים", 60, "ה'", "כיתה מתקשה"), planner.LastRequest);
    }

    /// <summary>המערך מגיע למורה כטקסט רגיל, גם כשהספק כתב ב-Markdown וב-LaTeX.</summary>
    [Fact]
    public async Task APlanTheProviderWroteInMarkdown_ReachesTheTeacherAsPlainText()
    {
        var planner = new FakePlanner(result: new LessonPlanResult(true, "## מטרות\n**חצי** הוא $\\frac{1}{2}$", null));
        var (client, _) = await TeacherClientAsync(planner);

        var response = await client.PostAsJsonAsync("/api/ai/lesson-plan", ValidRequest());

        response.EnsureSuccessStatusCode();
        Assert.Equal("מטרות\nחצי הוא 1/2", (await response.Content.ReadFromJsonAsync<Plan>())!.Text);
    }

    /// <summary>
    /// כשהספק נכשל המורה מקבלת את ההודעה בעברית, ומאחוריה את מה שהספק אמר — כדי שתוכל
    /// לומר מה קרה, ולא רק שזה לא עבד.
    /// </summary>
    [Fact]
    public async Task AFailedPlan_ComesBackWithTheMessageAndTheProvidersDetail()
    {
        var planner = new FakePlanner(result: new LessonPlanResult(false, null, "המכסה היומית נגמרה.", "429 quota exceeded"));
        var (client, _) = await TeacherClientAsync(planner);

        var response = await client.PostAsJsonAsync("/api/ai/lesson-plan", ValidRequest());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(new Failure("המכסה היומית נגמרה.", "429 quota exceeded"), await response.Content.ReadFromJsonAsync<Failure>());
    }

    [Theory]
    [InlineData("", "שברים", 45)]
    [InlineData("מתמטיקה", "", 45)]
    [InlineData("מתמטיקה", "שברים", 10)]
    [InlineData("מתמטיקה", "שברים", 300)]
    public async Task AnIncompleteRequest_IsRejected_BeforeTheProviderIsCalled(string subject, string topic, int minutes)
    {
        var planner = new FakePlanner();
        var (client, _) = await TeacherClientAsync(planner);

        var response = await client.PostAsJsonAsync("/api/ai/lesson-plan", new
        {
            subject, topic, durationMinutes = minutes, gradeLevel = (string?)null, notes = (string?)null
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Null(planner.LastRequest);
    }

    /// <summary>כל קריאה עולה כסף או מכסה, ולכן רק מורה מחוברת יכולה לבקש.</summary>
    [Fact]
    public async Task OnlyASignedInTeacher_CanUseThePlanner()
    {
        var planner = new FakePlanner();
        var (_, host) = await TeacherClientAsync(planner);
        var anonymous = host.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/ai/availability")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync("/api/ai/lesson-plan", ValidRequest())).StatusCode);

        var admin = await TestHelpers.CreateAuthorizedAdminClientAsync(factory);
        var adminOnHost = host.CreateClient();
        adminOnHost.DefaultRequestHeaders.Authorization = admin.DefaultRequestHeaders.Authorization;
        Assert.Equal(HttpStatusCode.Forbidden, (await adminOnHost.PostAsJsonAsync("/api/ai/lesson-plan", ValidRequest())).StatusCode);
        Assert.Null(planner.LastRequest);
    }

    // ----- עזר -----

    private static object ValidRequest() => new
    {
        subject = "מתמטיקה", topic = "שברים", durationMinutes = 45, gradeLevel = (string?)null, notes = (string?)null
    };

    /// <summary>מורה מחוברת, מול שרת שבו הספק הוא הכפיל. ההרשמה נעשית בשרת הרגיל — אותו מסד ואותם מפתחות.</summary>
    private async Task<(HttpClient Client, WebApplicationFactory<Program> Host)> TeacherClientAsync(FakePlanner planner)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "ai");
        var host = factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services => services.AddSingleton<ILessonPlanner>(planner)));
        _hosts.Add(host);
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = teacher.DefaultRequestHeaders.Authorization;
        return (client, host);
    }

    private sealed class FakePlanner(
        bool configured = true, string provider = "Claude", LessonPlanResult? result = null) : ILessonPlanner
    {
        public LessonPlanRequest? LastRequest { get; private set; }
        public bool IsConfigured => configured;
        public string ProviderName => provider;

        public Task<LessonPlanResult> BuildAsync(LessonPlanRequest request)
        {
            LastRequest = request;
            return Task.FromResult(result ?? new LessonPlanResult(true, "מערך", null));
        }
    }

    private sealed record Availability(bool LessonPlanner, string Provider);
    private sealed record Failure(string Message, string? Detail = null);
    private sealed record Plan([property: System.Text.Json.Serialization.JsonPropertyName("plan")] string Text);
}
