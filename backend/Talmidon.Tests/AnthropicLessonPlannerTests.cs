using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Talmidon.Infrastructure;
using Talmidon.Infrastructure.Ai;

namespace Talmidon.Tests;

/// <summary>
/// בניית מערך שיעור מול Claude: מה נשלח לספק, ואיך כל תשובה שלו הופכת למה שהמורה רואה —
/// מערך, סירוב, תשובה ריקה או תקלה. השרת מדומה; אין רשת ואין מפתח.
/// </summary>
public class AnthropicLessonPlannerTests
{
    private const string Key = "test-key-0123";
    private const string Plan = "מערך שיעור: פתיחה, הקניה, תרגול, סיכום.";

    private static readonly LessonPlanRequest Lesson = new("מתמטיקה", "שברים", 45, "כיתה ה'", null);

    /// <summary>
    /// בלי מפתח בהגדרות, המפתח נלקח ממשתנה הסביבה. הבדיקה משווה למה שמשתנה הסביבה מכיל
    /// בפועל, ולכן אינה תלויה במחשב שבו היא רצה.
    /// </summary>
    [Fact]
    public void WithoutAKeyInTheSettings_TheEnvironmentVariableDecides()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection([]).Build();
        var planner = new AnthropicLessonPlanner(
            new HttpClient(), configuration, NullLogger<AnthropicLessonPlanner>.Instance);

        Assert.Equal(
            !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY")), planner.IsConfigured);
    }

    [Fact]
    public async Task WithoutAKey_SaysSo_AndCallsNobody()
    {
        var http = new FakeHttp(_ => throw new InvalidOperationException("no call expected"));
        var planner = Planner(http, key: "");

        var result = await planner.BuildAsync(Lesson);

        Assert.False(planner.IsConfigured);
        Assert.False(result.Ok);
        Assert.Equal("התכונה אינה מוגדרת בשרת.", result.Error);
        Assert.Empty(http.Requests);
    }

    [Fact]
    public async Task ReturnsThePlan_AndAsksWithTheAgreedSettings()
    {
        var http = new FakeHttp(_ => Answer(Text(Plan)));
        var planner = Planner(http);

        var result = await planner.BuildAsync(Lesson);

        Assert.True(planner.IsConfigured);
        Assert.Equal("Claude", planner.ProviderName);
        Assert.True(result.Ok);
        Assert.Equal(Plan, result.Plan);
        Assert.Null(result.Error);

        var request = Assert.Single(http.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal("/v1/messages", request.Path);
        Assert.Equal(Key, request.Message.Headers.Authorization?.Parameter);
        Assert.Contains("server-side-fallback-2026-07-01", request.Message.Headers.GetValues("anthropic-beta"));

        var body = JsonDocument.Parse(request.Body).RootElement;
        Assert.Equal("claude-opus-5-5", body.GetProperty("model").GetString());
        Assert.Equal(8000, body.GetProperty("max_tokens").GetInt32());
        Assert.Equal("adaptive", body.GetProperty("thinking").GetProperty("type").GetString());
        Assert.Equal("medium", body.GetProperty("output_config").GetProperty("effort").GetString());
        Assert.Equal("default", body.GetProperty("fallbacks").GetString());
        Assert.Equal(LessonPlanPrompt.System, body.GetProperty("system").GetString());
        var message = Assert.Single(body.GetProperty("messages").EnumerateArray());
        Assert.Equal("user", message.GetProperty("role").GetString());
        Assert.Equal(LessonPlanPrompt.Details(Lesson), message.GetProperty("content").GetString());
    }

    [Fact]
    public async Task UsesTheModelFromConfiguration()
    {
        var http = new FakeHttp(_ => Answer(Text(Plan)));

        await Planner(http, model: "claude-sonnet-5").BuildAsync(Lesson);

        var body = JsonDocument.Parse(Assert.Single(http.Requests).Body).RootElement;
        Assert.Equal("claude-sonnet-5", body.GetProperty("model").GetString());
    }

    /// <summary>החשיבה עצמה אינה חלק מהמערך: רק בלוקי הטקסט מגיעים למורה, מחוברים ובלי רווחים בקצוות.</summary>
    [Fact]
    public async Task JoinsTheTextBlocks_AndLeavesTheThinkingOut()
    {
        var http = new FakeHttp(_ => Answer(Thinking(), Text("  פתיחה"), Text("סיכום  \\n")));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal("פתיחה\nסיכום", result.Plan);
    }

    /// <summary>
    /// כשהמודל דוחה בטעות והספק מעביר את הבקשה למודל חלופי, התשובה מגיעה עם סימון
    /// המעבר. המורה מקבלת את המערך כרגיל; הסימון עצמו אינו חלק ממנו.
    /// </summary>
    [Fact]
    public async Task APlanFromTheFallbackModel_IsReturnedLikeAnyOther()
    {
        var http = new FakeHttp(_ => Answer(
            """{"type":"fallback","from":{"model":"claude-opus-5-5"},"to":{"model":"claude-opus-4-8"}}""",
            Text(Plan)));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(Plan, result.Plan);
    }

    /// <summary>סירוב שגם המודל החלופי עומד בו (או שאין לו חלופה) מגיע למורה כבקשה שנדחתה.</summary>
    [Fact]
    public async Task ARefusal_IsReported_AsADeclinedRequest()
    {
        var http = new FakeHttp(_ => Answer([], "refusal"));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Null(result.Plan);
        Assert.Equal("הבקשה נדחתה. נסי לנסח את הנושא אחרת.", result.Error);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AnAnswerWithoutText_AsksToTryAgain(bool withThinking)
    {
        var blocks = withThinking ? new[] { Thinking(), Text("   ") } : [];
        var http = new FakeHttp(_ => Answer(blocks));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Equal("לא התקבל מערך שיעור. נסי שוב.", result.Error);
    }

    /// <summary>הודעת השגיאה של הספק עלולה להכיל פרטי חשבון, ולכן אינה מגיעה למורה.</summary>
    [Fact]
    public async Task AProviderError_GivesAGenericMessage_WithoutTheProvidersWords()
    {
        var http = new FakeHttp(_ => FakeHttp.Json(
            """{"type":"error","error":{"type":"authentication_error","message":"account acct-77 key revoked"}}""",
            HttpStatusCode.Unauthorized));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Equal("בניית המערך נכשלה. נסי שוב בעוד רגע.", result.Error);
        Assert.DoesNotContain("acct-77", result.Error);
        Assert.Null(result.Detail);
        Assert.Single(http.Requests);
    }

    [Fact]
    public async Task AnAnswerThatIsNotAMessage_GivesTheSameGenericMessage()
    {
        var http = new FakeHttp(_ => FakeHttp.Json("<html>bad gateway</html>"));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Equal("בניית המערך נכשלה. נסי שוב בעוד רגע.", result.Error);
    }

    /// <summary>
    /// בשרת עצמו המתכנן נבנה עם HttpClient מהמפעל. מגבלת הזמן שלו מבוטלת, כי מערך עם
    /// חשיבה יכול להימשך יותר מ-100 השניות של ברירת המחדל; ה-SDK מחזיק מגבלה משלו.
    /// </summary>
    [Fact]
    public void TheServer_BuildsIt_WithAClientThatDoesNotCutLongAnswersShort()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Default"] = "Host=unused",
            ["Ai:Provider"] = "anthropic",
            ["Anthropic:ApiKey"] = Key
        }).Build();
        using var services = new ServiceCollection()
            .AddLogging()
            .AddSingleton<IConfiguration>(configuration)
            .AddInfrastructure(configuration)
            .BuildServiceProvider();
        using var scope = services.CreateScope();

        var planner = scope.ServiceProvider.GetRequiredService<ILessonPlanner>();

        Assert.IsType<AnthropicLessonPlanner>(planner);
        Assert.True(planner.IsConfigured);
        var http = services.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(ILessonPlanner));
        Assert.Equal(Timeout.InfiniteTimeSpan, http.Timeout);
    }

    private static AnthropicLessonPlanner Planner(FakeHttp http, string key = Key, string? model = null)
    {
        var settings = new Dictionary<string, string?> { ["Anthropic:ApiKey"] = key };
        if (model is not null) settings["Ai:Anthropic:Model"] = model;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();

        return new AnthropicLessonPlanner(
            http.Client(), configuration, NullLogger<AnthropicLessonPlanner>.Instance);
    }

    private static string Text(string text) => $$"""{"type":"text","text":"{{text}}"}""";

    private static string Thinking() => """{"type":"thinking","thinking":"","signature":"sig"}""";

    private static HttpResponseMessage Answer(params string[] blocks) => Answer(blocks, "end_turn");

    private static HttpResponseMessage Answer(string[] blocks, string stopReason) =>
        FakeHttp.Json($$$"""
            {"id":"msg_test","type":"message","role":"assistant","model":"claude-opus-5-5",
             "content":[{{{string.Join(",", blocks)}}}],
             "stop_reason":"{{{stopReason}}}","stop_sequence":null,
             "usage":{"input_tokens":10,"output_tokens":20}}
            """);
}
