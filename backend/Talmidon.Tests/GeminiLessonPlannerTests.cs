using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Talmidon.Infrastructure.Ai;

namespace Talmidon.Tests;

/// <summary>
/// בניית מערך שיעור מול Gemini, כשהספק עונה כל מה שהוא יכול לענות. רוב הקוד כאן הוא
/// טיפול בתקלות — מודל שנעלם, עומס, מכסה, תשובה שנחסמה או נקטעה — וכל אחת מהן היא
/// מה שמורה אמיתית רואה ביום שזה קורה. השרת מדומה; אין רשת ואין מפתח.
/// </summary>
public class GeminiLessonPlannerTests
{
    private const string Key = "test-key-0123";
    private const string Plan = "מערך שיעור: פתיחה, הקניה, תרגול, סיכום.";

    private static readonly LessonPlanRequest Lesson = new("מתמטיקה", "שברים", 45, "כיתה ה'", null);

    [Fact]
    public async Task WithoutAKey_SaysSo_AndCallsNobody()
    {
        var http = new FakeHttp(_ => throw new InvalidOperationException("no call expected"));

        var result = await Planner(http, key: "").BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Equal("התכונה אינה מוגדרת בשרת.", result.Error);
        Assert.Empty(http.Requests);
    }

    [Fact]
    public async Task ReturnsThePlan_FromTheConfiguredModel_WithThinkingOff()
    {
        var http = new FakeHttp(_ => Answer(Plan));
        var resolver = new GeminiModelResolver();

        var result = await Planner(http, resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(Plan, result.Plan);
        var request = Assert.Single(http.Requests);
        Assert.Equal(HttpMethod.Post, request.Method);
        Assert.Equal("gemini-2.5-flash", ModelOf(request));
        Assert.Contains($"key={Key}", request.Uri.Query);
        Assert.Contains("\"thinkingBudget\":0", request.Body);
        var details = JsonDocument.Parse(request.Body).RootElement
            .GetProperty("contents")[0].GetProperty("parts")[0].GetProperty("text").GetString();
        Assert.Contains("שברים", details);
        Assert.Equal("gemini-2.5-flash", resolver.Resolved);
    }

    [Fact]
    public async Task JoinsAnAnswerThatArrivesInSeveralParts()
    {
        var http = new FakeHttp(_ => FakeHttp.Json("""
            {"candidates":[{"content":{"parts":[{"text":"פתיחה"},{"thought":true},{"text":"סיכום"}]}}]}
            """));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.Equal("פתיחה\nסיכום", result.Plan);
    }

    /// <summary>שמות המודלים של Gemini מתחלפים. שם שנעלם מוביל לשאלה מה כן זמין, ולא לשגיאה.</summary>
    [Fact]
    public async Task AMissingModel_IsReplacedByTheBestOneTheKeyCanUse()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get
            ? Models("gemini-1.5-pro", "gemini-2.0-flash", "text-embedding-004")
            : ModelOf(r) == "gemini-old" ? NotFound() : Answer(Plan));
        var resolver = new GeminiModelResolver();

        var result = await Planner(http, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(["gemini-old", "models", "gemini-2.0-flash"], http.Requests.Select(ModelOf));
        Assert.Equal("gemini-2.0-flash", resolver.Resolved);
        Assert.Equal(["gemini-2.0-flash", "gemini-1.5-pro"], resolver.Available);
    }

    [Fact]
    public async Task AModelThatWorkedIsUsedNextTime_WithoutAskingAgain()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get
            ? Models("gemini-2.0-flash")
            : ModelOf(r) == "gemini-old" ? NotFound() : Answer(Plan));
        var resolver = new GeminiModelResolver();
        await Planner(http, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        // ה-planner נוצר מחדש לכל בקשה; הזיכרון הוא של ה-resolver
        var second = new FakeHttp(_ => Answer(Plan));
        await Planner(second, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        Assert.Equal("gemini-2.0-flash", ModelOf(Assert.Single(second.Requests)));
    }

    /// <summary>רשימת המודלים כמעט אינה משתנה. שואלים עליה פעם אחת, לא בכל תקלה.</summary>
    [Fact]
    public async Task TheModelListIsFetchedOnce()
    {
        var resolver = new GeminiModelResolver();
        var first = new FakeHttp(r => r.Method == HttpMethod.Get
            ? Models("gemini-2.5-flash", "gemini-2.0-flash")
            : ModelOf(r) == "gemini-old" ? NotFound() : Answer(Plan));
        await Planner(first, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        // מאוחר יותר המודל שנבחר עמוס, וצריך את הבא בתור — מהרשימה שכבר יש
        var later = new FakeHttp(r => r.Method == HttpMethod.Get
            ? throw new InvalidOperationException("the list was already known")
            : ModelOf(r) == "gemini-2.5-flash" ? Status(HttpStatusCode.ServiceUnavailable) : Answer(Plan));
        var result = await Planner(later, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.DoesNotContain(later.Requests, r => r.Method == HttpMethod.Get);
        Assert.Equal("gemini-2.0-flash", resolver.Resolved);
    }

    [Fact]
    public async Task AMissingModelWithNoReplacement_TellsWhichSettingToFix()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get ? Models() : NotFound());

        var result = await Planner(http, model: "gemini-old").BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("Ai:Gemini:Model", result.Error);
    }

    [Fact]
    public async Task AModelThatRejectsThinkingOff_IsAskedAgainWithThinkingOn_AndRemembered()
    {
        var http = new FakeHttp(r => r.Body.Contains("thinkingBudget")
            ? FakeHttp.Json("""{"error":{"message":"Invalid value for thinking_budget: 0"}}""", HttpStatusCode.BadRequest)
            : Answer(Plan));
        var resolver = new GeminiModelResolver();

        var result = await Planner(http, resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(2, http.Requests.Count);
        Assert.DoesNotContain("thinkingBudget", http.Requests[1].Body);
        Assert.True(resolver.ThinkingRequired);
    }

    [Fact]
    public async Task ABusyProvider_IsTriedAgain()
    {
        var calls = 0;
        var http = new FakeHttp(_ => ++calls == 1 ? Status(HttpStatusCode.ServiceUnavailable) : Answer(Plan));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(2, http.Requests.Count);
    }

    /// <summary>עומס הוא לכל מודל בנפרד. כשהמודל הזה עמוס גם אחרי הניסיונות, מנסים מודל אחר.</summary>
    [Fact]
    public async Task AModelBusyThroughEveryRetry_GivesWayToAnother()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get
            ? Models("gemini-2.5-flash", "gemini-2.0-flash")
            : ModelOf(r) == "gemini-2.5-flash" ? Status(HttpStatusCode.ServiceUnavailable) : Answer(Plan));
        var resolver = new GeminiModelResolver();

        var result = await Planner(http, resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(3, http.Requests.Count(r => ModelOf(r) == "gemini-2.5-flash"));
        Assert.Equal("gemini-2.0-flash", resolver.Resolved);
    }

    [Fact]
    public async Task BusyEverywhere_SaysToTryAgainInAMinute()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get
            ? Models("gemini-2.5-flash", "gemini-2.0-flash")
            : Status(HttpStatusCode.ServiceUnavailable));
        var resolver = new GeminiModelResolver();

        var result = await Planner(http, resolver: resolver).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("עמוס", result.Error);
        Assert.Null(resolver.Resolved);
    }

    /// <summary>מכסה שנגמרה אינה עומס: ניסיון חוזר רק ישרוף עוד מכסה.</summary>
    [Fact]
    public async Task AnExhaustedQuota_IsNotRetried()
    {
        var http = new FakeHttp(_ => Status(HttpStatusCode.TooManyRequests));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("מכסת", result.Error);
        Assert.Single(http.Requests);
    }

    /// <summary>
    /// שגיאה אחרת מציגה את מספרה — בלעדיו כל כשל נראה זהה. הפרטים הטכניים עוברים הלאה,
    /// אבל המפתח לעולם לא: גם אם הספק חוזר עליו בגוף התשובה.
    /// </summary>
    [Fact]
    public async Task AnyOtherError_ShowsItsStatus_ButNeverTheKey()
    {
        var http = new FakeHttp(r => FakeHttp.Json(
            $$$"""{"error":{"message":"API key not valid for {{{r.Uri}}}"}}""", HttpStatusCode.Forbidden));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("שגיאה 403", result.Error);
        Assert.Contains("API key not valid", result.Detail);
        Assert.DoesNotContain(Key, result.Detail);
        Assert.Single(http.Requests);
    }

    [Theory]
    [InlineData("""{"promptFeedback":{"blockReason":"SAFETY"}}""")]
    [InlineData("""{"candidates":[{"finishReason":"PROHIBITED_CONTENT"}]}""")]
    public async Task ABlockedAnswer_SuggestsRewordingTheTopic(string body)
    {
        var http = new FakeHttp(_ => FakeHttp.Json(body));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("מסנן התוכן", result.Error);
    }

    /// <summary>
    /// מודל שחושב יכול לכלות את כל תקציב הפלט על החשיבה ולהחזיר כלום "בהצלחה". אז מבקשים
    /// שוב, הפעם בלי חשיבה.
    /// </summary>
    [Fact]
    public async Task AThinkingModelThatSpentItsBudget_IsAskedAgainWithoutThinking()
    {
        var http = new FakeHttp(r => r.Body.Contains("thinkingBudget")
            ? Answer(Plan)
            : FakeHttp.Json("""{"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[]}}]}"""));

        // pro אינו מקבל כיבוי חשיבה, ולכן הניסיון הראשון יוצא עם חשיבה
        var result = await Planner(http, model: "gemini-2.5-pro").BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.DoesNotContain("thinkingBudget", http.Requests[0].Body);
        Assert.Contains("thinkingBudget", http.Requests[1].Body);
    }

    [Fact]
    public async Task AnEmptyAnswer_SaysNoPlanArrived()
    {
        var http = new FakeHttp(_ => FakeHttp.Json("""{"candidates":[{"finishReason":"STOP","content":{"parts":[]}}]}"""));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Equal("לא התקבל מערך שיעור. נסי שוב.", result.Error);
        Assert.Contains("finishReason=STOP", result.Detail);
    }

    [Fact]
    public async Task ADroppedConnection_IsTriedAgain_ThenExplained()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get
            ? Models()
            : throw new HttpRequestException("Connection reset"));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("לא הצלחנו להגיע", result.Error);
        Assert.Equal(3, http.Requests.Count(r => r.Method == HttpMethod.Post));
    }

    /// <summary>
    /// בלי מפתח בהגדרות, המפתח נלקח ממשתנה הסביבה. בלי שניהם — התכונה כבויה. הבדיקה
    /// אינה מניחה דבר על הסביבה שבה היא רצה: היא משווה למה שמשתנה הסביבה מכיל בפועל.
    /// </summary>
    [Fact]
    public void WithoutAKeyInTheSettings_TheEnvironmentVariableDecides()
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection([]).Build();
        var planner = new GeminiLessonPlanner(
            new HttpClient(), new GeminiModelResolver(), configuration, NullLogger<GeminiLessonPlanner>.Instance);

        Assert.Equal(
            !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("GEMINI_API_KEY")), planner.IsConfigured);
        Assert.Equal("Gemini", planner.ProviderName);
    }

    /// <summary>מודל שכבר דחה את כיבוי החשיבה לא מתבקש לכבות אותה שוב — אין טעם לשלם על אותה דחייה.</summary>
    [Fact]
    public async Task AModelKnownToRequireThinking_IsAskedWithThinkingOnFromTheStart()
    {
        var http = new FakeHttp(_ => Answer(Plan));
        var resolver = new GeminiModelResolver();
        resolver.RememberThinkingRequired();

        var result = await Planner(http, resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.DoesNotContain("thinkingBudget", Assert.Single(http.Requests).Body);
    }

    /// <summary>
    /// כשהשם אינו קיים וגם רשימת המודלים לא נטענה, אין ממה לבחור. המורה מקבלת את אותה
    /// הודעה כמו כשאין תחליף, ולא שגיאה על רשימה שהיא לא ביקשה.
    /// </summary>
    [Theory]
    [InlineData("error")]
    [InlineData("no-models-field")]
    [InlineData("not-json")]
    [InlineData("dropped")]
    public async Task AMissingModel_WhenTheModelListCannotBeRead_TellsWhichSettingToFix(string listing)
    {
        var resolver = new GeminiModelResolver();
        var http = new FakeHttp(r => r.Method != HttpMethod.Get
            ? NotFound()
            : listing switch
            {
                "error" => Status(HttpStatusCode.InternalServerError),
                "no-models-field" => FakeHttp.Json("{}"),
                "not-json" => FakeHttp.Json("<html>"),
                _ => throw new HttpRequestException("Connection reset"),
            });

        var result = await Planner(http, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Contains("Ai:Gemini:Model", result.Error);
        Assert.Null(resolver.Available);
    }

    /// <summary>
    /// רשומה ברשימת המודלים בלי שם, או בלי רשימת שיטות תקינה, אינה מפילה את הבחירה —
    /// היא פשוט אינה מועמדת.
    /// </summary>
    [Fact]
    public async Task IncompleteEntriesInTheModelList_AreSkipped()
    {
        var http = new FakeHttp(r => r.Method == HttpMethod.Get
            ? FakeHttp.Json("""
                {"models":[
                  {"supportedGenerationMethods":["generateContent"]},
                  {"name":null,"supportedGenerationMethods":["generateContent"]},
                  {"name":"models/gemini-2.5-pro","supportedGenerationMethods":"generateContent"},
                  {"name":"models/gemini-1.5-pro"},
                  {"name":"models/gemini-2.0-flash","supportedGenerationMethods":["generateContent"]}
                ]}
                """)
            : ModelOf(r) == "gemini-old" ? NotFound() : Answer(Plan));
        var resolver = new GeminiModelResolver();

        var result = await Planner(http, model: "gemini-old", resolver: resolver).BuildAsync(Lesson);

        Assert.True(result.Ok);
        Assert.Equal(["gemini-2.0-flash"], resolver.Available);
    }

    /// <summary>תשובת הספק שנחסמה מסיבה שאינה מצוינת — עדיין "לא התקבל מערך", לא חסימה.</summary>
    [Fact]
    public async Task FeedbackWithoutABlockReason_IsNotTreatedAsBlocked()
    {
        var http = new FakeHttp(_ => FakeHttp.Json("""{"promptFeedback":{"safetyRatings":[]},"candidates":[]}"""));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.Equal("לא התקבל מערך שיעור. נסי שוב.", result.Error);
        Assert.Contains("blockReason=-", result.Detail);
    }

    /// <summary>גוף שגיאה ארוך אינו מגיע שלם למסך: התיאור נקטע, והמפתח עדיין לא מופיע.</summary>
    [Fact]
    public async Task ALongErrorBody_IsShortenedInTheDetails()
    {
        var longMessage = new string('x', 2000);
        var http = new FakeHttp(r => FakeHttp.Json(
            $$$"""{"error":{"message":"{{{longMessage}}} {{{r.Uri}}}"}}""", HttpStatusCode.Forbidden));

        var result = await Planner(http).BuildAsync(Lesson);

        Assert.False(result.Ok);
        Assert.EndsWith("…", result.Detail);
        Assert.True(result.Detail!.Length < 400);
        Assert.DoesNotContain(Key, result.Detail);
    }

    // ----- עזר -----

    private static GeminiLessonPlanner Planner(
        FakeHttp http, string key = Key, string? model = null, GeminiModelResolver? resolver = null)
    {
        var settings = new Dictionary<string, string?> { ["Ai:Gemini:ApiKey"] = key };
        if (model is not null) settings["Ai:Gemini:Model"] = model;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();

        return new GeminiLessonPlanner(
            http.Client(), resolver ?? new GeminiModelResolver(), configuration,
            NullLogger<GeminiLessonPlanner>.Instance)
        {
            RetryDelays = [TimeSpan.Zero, TimeSpan.Zero]
        };
    }

    /// <summary>"/v1beta/models/gemini-2.5-flash:generateContent" → "gemini-2.5-flash"; רשימת המודלים → "models".</summary>
    private static string ModelOf(FakeHttp.Request request)
    {
        var last = request.Path.Split('/')[^1];
        return last.Split(':')[0];
    }

    private static HttpResponseMessage Answer(string text) =>
        FakeHttp.Json($$"""{"candidates":[{"content":{"parts":[{"text":"{{text}}"}]},"finishReason":"STOP"}]}""");

    private static HttpResponseMessage Models(params string[] names) =>
        FakeHttp.Json($$"""
            {"models":[{{string.Join(",", names.Select(n =>
                $$"""{"name":"models/{{n}}","supportedGenerationMethods":["generateContent"]}"""))}}]}
            """);

    private static HttpResponseMessage NotFound() =>
        FakeHttp.Json("""{"error":{"code":404,"message":"models/gemini-old is not found"}}""", HttpStatusCode.NotFound);

    private static HttpResponseMessage Status(HttpStatusCode status) =>
        FakeHttp.Json($$$"""{"error":{"code":{{{(int)status}}},"message":"try later"}}""", status);
}
