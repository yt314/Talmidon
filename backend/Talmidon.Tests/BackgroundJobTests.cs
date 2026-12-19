using System.Net.Http.Json;
using Hangfire;
using Hangfire.Storage;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Talmidon.Api.Contracts;
using Talmidon.Domain.Entities;
using Talmidon.Domain.Enums;
using Talmidon.Infrastructure.BackgroundJobs;
using Talmidon.Infrastructure.Data;
using Talmidon.Infrastructure.Diagnostics;
using Talmidon.Infrastructure.Email;

namespace Talmidon.Tests;

/// <summary>
/// המשימות שרצות לבד, בלי שאיש לוחץ על כפתור: תזכורות לשיעורים, ייצור שיעורים מסדרות,
/// תזכורות תשלום וניקוי יומן התקלות. כשאחת מהן נשברת אין מסך שמראה את זה — ההורה פשוט
/// לא מקבל תזכורת, והשיעורים של השבוע הבא פשוט לא מופיעים בלוח.
///
/// כל משימה נקראת כאן ישירות, כמו ש-Hangfire קורא לה. הן סורקות את כל הדיירים בבסיס
/// הנתונים המשותף לבדיקות, ולכן כל בדיקה מסננת לפי הנמען, התלמיד או הסדרה שיצרה בעצמה.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class BackgroundJobTests(TalmidonWebApplicationFactory factory)
{
    // ----- תזכורות לשיעורים -----

    [Fact]
    public async Task LessonReminders_OneEmailPerParent_ForLessonsInTheNext24Hours()
    {
        var f = await CreateFamilyAsync("remind");
        var soon = await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(3));
        var tonight = await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(20));
        var later = await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(30));

        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());

        var mail = Assert.Single(Reminders(f.ParentEmail));
        Assert.StartsWith("תזכורת: 2 שיעורים קרובים", mail.Subject);
        Assert.Contains(EmailTime.LongDateAndTime(soon.StartTime), mail.HtmlBody);
        Assert.Contains(EmailTime.LongDateAndTime(tonight.StartTime), mail.HtmlBody);
        Assert.DoesNotContain(EmailTime.LongDateAndTime(later.StartTime), mail.HtmlBody);
        // הקרוב ביותר ראשון
        Assert.True(mail.HtmlBody.IndexOf(EmailTime.LongDateAndTime(soon.StartTime), StringComparison.Ordinal)
            < mail.HtmlBody.IndexOf(EmailTime.LongDateAndTime(tonight.StartTime), StringComparison.Ordinal));

        var sent = await ReminderSentAtAsync(soon.Id, tonight.Id, later.Id);
        Assert.NotNull(sent[soon.Id]);
        Assert.NotNull(sent[tonight.Id]);
        Assert.Null(sent[later.Id]);
    }

    [Fact]
    public async Task LessonReminders_AreNotSentTwice()
    {
        var f = await CreateFamilyAsync("remindOnce");
        await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(5));

        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());
        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());

        Assert.Single(Reminders(f.ParentEmail));
    }

    [Fact]
    public async Task LessonReminders_ParentOfTwo_GetsOneEmailNamingBoth()
    {
        var f = await CreateFamilyAsync("remindSiblings", studentNames: ["נועה", "איתי"]);
        await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(4));
        await CreateLessonAsync(f.Teacher, f.StudentIds[1], DateTimeOffset.UtcNow.AddHours(6));

        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());

        var mail = Assert.Single(Reminders(f.ParentEmail));
        Assert.Contains("נועה", mail.HtmlBody);
        Assert.Contains("איתי", mail.HtmlBody);
    }

    [Fact]
    public async Task LessonReminders_SkipLessonsThatAreNoLongerScheduled()
    {
        var f = await CreateFamilyAsync("remindCancelled");
        var lesson = await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(5));
        await WithDbAsync(db => db.Lessons.IgnoreQueryFilters()
            .Where(l => l.Id == lesson.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(l => l.Status, LessonStatus.Cancelled)));

        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());

        Assert.Empty(Reminders(f.ParentEmail));
        Assert.Null((await ReminderSentAtAsync(lesson.Id))[lesson.Id]);
    }

    /// <summary>
    /// תזכורת שלא יצאה לא מפילה את המשימה (שאר ההורים עדיין מקבלים) ונרשמת ביומן התקלות —
    /// המקום היחיד שבו מישהו יראה אותה. השיעור לא מסומן, כך שהריצה של השעה הבאה שולחת אותה:
    /// תקלה של שעה בשרת הדואר לא מוחקת תזכורות לתמיד.
    /// </summary>
    [Fact]
    public async Task LessonReminders_AFailedSendIsLogged_AndSentOnTheNextRun()
    {
        var since = DateTimeOffset.UtcNow;
        var f = await CreateFamilyAsync("remindFails");
        var lesson = await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(5));

        await RunReminderJobWithAsync(new FailingEmailSender());

        Assert.Empty(Reminders(f.ParentEmail));
        Assert.Null((await ReminderSentAtAsync(lesson.Id))[lesson.Id]);
        var logged = await WithDbAsync(db => db.ErrorLog
            .Where(e => e.Kind == nameof(MailServerDownException) && e.OccurredAt >= since)
            .ToListAsync());
        var entry = Assert.Single(logged);
        Assert.Equal("job", entry.Source);
        Assert.Equal("lesson-reminders/send", entry.Path);

        // השרת חזר
        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());

        Assert.Single(Reminders(f.ParentEmail));
        Assert.NotNull((await ReminderSentAtAsync(lesson.Id))[lesson.Id]);
    }

    /// <summary>
    /// כשרק כתובת של הורה אחד נכשלת, השני קיבל — ולכן השיעור מסומן. אחרת ההורה שכן קיבל
    /// היה מקבל את אותה תזכורת שוב בכל שעה, עד תחילת השיעור.
    /// </summary>
    [Fact]
    public async Task LessonReminders_WhenOnlyOneParentFails_TheOtherIsNotRemindedAgain()
    {
        var f = await CreateFamilyAsync("remindHalf", parents: 2);
        var lesson = await CreateLessonAsync(f.Teacher, f.StudentIds[0], DateTimeOffset.UtcNow.AddHours(5));
        var failing = f.ParentEmails[1];

        await RunReminderJobWithAsync(new FailingEmailSender(failing, factory.SentEmails));
        await RunAsync<LessonReminderJob>(job => job.RunForAllTenantsAsync());

        Assert.Single(Reminders(f.ParentEmails[0]));
        Assert.Empty(Reminders(failing));
        Assert.NotNull((await ReminderSentAtAsync(lesson.Id))[lesson.Id]);
    }

    // ----- ייצור שיעורים מסדרות -----

    [Fact]
    public async Task SeriesGeneration_CreatesTheComingOccurrences_AndClosesAFinishedSeries()
    {
        var f = await CreateFamilyAsync("series");
        var seriesId = await AddSeriesAsync(f.StudentIds[0], occurrenceCount: 3, isActive: true);

        var created = await RunAsync<LessonSeriesGenerationJob, int>(job => job.RunForAllTenantsAsync());

        var lessons = await SeriesLessonsAsync(seriesId);
        Assert.True(created >= 3);
        Assert.Equal(3, lessons.Count);
        Assert.All(lessons, l => Assert.Equal(LessonStatus.Scheduled, l.Status));
        Assert.Equal([7, 7], lessons.Zip(lessons.Skip(1), (a, b) => (b.StartTime - a.StartTime).Days));

        var series = await WithDbAsync(db => db.LessonSeries.IgnoreQueryFilters().SingleAsync(s => s.Id == seriesId));
        Assert.False(series.IsActive);
        Assert.Equal(3, series.OccurrencesGenerated);

        // ריצה נוספת לא מוסיפה דבר: הסדרה מוצתה
        await RunAsync<LessonSeriesGenerationJob, int>(job => job.RunForAllTenantsAsync());
        Assert.Equal(3, (await SeriesLessonsAsync(seriesId)).Count);
    }

    [Fact]
    public async Task SeriesGeneration_LeavesAStoppedSeriesAlone()
    {
        var f = await CreateFamilyAsync("seriesStopped");
        var seriesId = await AddSeriesAsync(f.StudentIds[0], occurrenceCount: 3, isActive: false);

        await RunAsync<LessonSeriesGenerationJob, int>(job => job.RunForAllTenantsAsync());

        Assert.Empty(await SeriesLessonsAsync(seriesId));
    }

    // ----- תזכורות תשלום -----

    [Fact]
    public async Task PaymentReminders_MonthlyRun_RemindsEveryParentWithOpenCharges()
    {
        var a = await CreateFamilyAsync("payA");
        var b = await CreateFamilyAsync("payB");
        await CreateOpenChargeAsync(a, 150m);
        await CreateOpenChargeAsync(b, 200m);

        await RunAsync<MonthlyPaymentReminderJob, int>(job => job.RunForAllTenantsAsync());

        var toA = Assert.Single(PaymentReminders(a.ParentEmail));
        Assert.Equal(EmailSubjects.PaymentReminder(150m, 1), toA.Subject);
        var toB = Assert.Single(PaymentReminders(b.ParentEmail));
        Assert.Equal(EmailSubjects.PaymentReminder(200m, 1), toB.Subject);
    }

    /// <summary>הכפתור של המורה שולח רק להורים שלה — לא לכל מי שיש לו חוב במערכת.</summary>
    [Fact]
    public async Task PaymentReminders_TeachersButton_RemindsOnlyHerOwnParents()
    {
        var a = await CreateFamilyAsync("payMine");
        var b = await CreateFamilyAsync("payOther");
        await CreateOpenChargeAsync(a, 150m);
        await CreateOpenChargeAsync(b, 200m);

        var response = await a.Teacher.PostAsync("/api/payments/send-monthly-reminders", null);
        response.EnsureSuccessStatusCode();

        Assert.Single(PaymentReminders(a.ParentEmail));
        Assert.Empty(PaymentReminders(b.ParentEmail));
    }

    // ----- ניקוי יומן התקלות -----

    [Fact]
    public async Task ErrorLogCleanup_RemovesEntriesOlderThanTheRetention_AndKeepsTheRest()
    {
        var marker = Guid.NewGuid().ToString("N");
        var old = NewLogEntry(marker, DateTimeOffset.UtcNow - ErrorLogCleanupJob.Retention - TimeSpan.FromDays(1));
        var recent = NewLogEntry(marker, DateTimeOffset.UtcNow - ErrorLogCleanupJob.Retention + TimeSpan.FromDays(1));
        await WithDbAsync(db =>
        {
            db.ErrorLog.AddRange(old, recent);
            return db.SaveChangesAsync();
        });

        var removed = await RunAsync<ErrorLogCleanupJob, int>(job => job.RunAsync());

        Assert.True(removed >= 1);
        var left = await WithDbAsync(db => db.ErrorLog.Where(e => e.Message == marker).Select(e => e.Id).ToListAsync());
        Assert.Equal([recent.Id], left);
    }

    // ----- מה שמשותף לכולן -----

    /// <summary>משימה שנכשלה כולה נרשמת ביומן תחת שמה — ונזרקת הלאה, כדי ש-Hangfire ינסה שוב.</summary>
    [Fact]
    public async Task AFailingJob_IsLoggedUnderItsName_AndStillFails()
    {
        var jobName = $"test-job-{Guid.NewGuid():N}";
        using (var scope = factory.Services.CreateScope())
        {
            var errorLog = scope.ServiceProvider.GetRequiredService<IErrorLog>();
            await Assert.ThrowsAsync<MailServerDownException>(() =>
                errorLog.RecordFailuresAsync<int>(jobName, () => throw new MailServerDownException()));
        }

        var entry = await WithDbAsync(db => db.ErrorLog.SingleAsync(e => e.Path == jobName));
        Assert.Equal("job", entry.Source);
        Assert.Equal(nameof(MailServerDownException), entry.Kind);
    }

    /// <summary>
    /// המשימות רשומות עם הלוח שלהן גם כשהשרת שמריץ אותן לא עולה. כך משימה שנמחקה
    /// מהרישום, או שהלוח שלה השתנה בטעות, נתפסת כאן ולא אחרי חודש בלי תזכורות.
    /// </summary>
    [Fact]
    public void EveryJobIsScheduled()
    {
        using var connection = factory.Services.GetRequiredService<JobStorage>().GetConnection();
        var schedule = connection.GetRecurringJobs().ToDictionary(j => j.Id, j => j.Cron);

        Assert.Equal(Cron.Hourly(), schedule["lesson-reminders"]);
        Assert.Equal(Cron.Daily(), schedule["lesson-series-generation"]);
        Assert.Equal(Cron.Monthly(), schedule["monthly-payment-reminders"]);
        Assert.Equal(Cron.Daily(), schedule["error-log-cleanup"]);
    }

    /// <summary>שרת Hangfire לא רץ בבדיקות — אחרת משימה אמיתית יכלה לרוץ באמצע אחת מהן.</summary>
    [Fact]
    public void NoJobServerRunsDuringTests()
    {
        var hangfire = typeof(BackgroundJobServerHostedService).Assembly;
        Assert.DoesNotContain(factory.Services.GetServices<IHostedService>(), s => s.GetType().Assembly == hangfire);
    }

    // ----- עזר -----

    private sealed record Family(HttpClient Teacher, Guid[] StudentIds, string[] ParentEmails)
    {
        public string ParentEmail => ParentEmails[0];
    }

    private sealed class MailServerDownException() : Exception("The mail server is down.");

    private sealed class AddressRejectedException() : Exception("The mail server rejected the address.");

    /// <summary>
    /// שרת דואר שנופל לכל הנמענים, או שדוחה רק כתובת אחת ושאר הדואר יוצא כרגיל.
    /// לכל מקרה חריגה משלו: היומן כותב את אותה תקלה באותו נתיב פעם בדקה בלבד, ואילו שני
    /// המקרים זרקו אותה חריגה — הבדיקה שרצה שנייה לא הייתה מוצאת את השורה שלה.
    /// </summary>
    private sealed class FailingEmailSender(string? onlyFor = null, IEmailSender? others = null) : IEmailSender
    {
        public Task SendAsync(string toEmail, string subject, string htmlBody, CancellationToken ct = default) =>
            onlyFor is null ? throw new MailServerDownException()
            : toEmail == onlyFor ? throw new AddressRejectedException()
            : others!.SendAsync(toEmail, subject, htmlBody, ct);
    }

    private async Task RunReminderJobWithAsync(IEmailSender sender)
    {
        using var scope = factory.Services.CreateScope();
        await ActivatorUtilities.CreateInstance<LessonReminderJob>(scope.ServiceProvider, sender).RunForAllTenantsAsync();
    }

    private IEnumerable<TalmidonWebApplicationFactory.SentEmail> Reminders(string email) =>
        factory.SentEmails.To(email).Where(e => e.Subject.StartsWith("תזכורת: "));

    private IEnumerable<TalmidonWebApplicationFactory.SentEmail> PaymentReminders(string email) =>
        factory.SentEmails.To(email).Where(e => e.Subject.StartsWith("תזכורת תשלום"));

    private async Task RunAsync<TJob>(Func<TJob, Task> run) where TJob : notnull
    {
        using var scope = factory.Services.CreateScope();
        await run(scope.ServiceProvider.GetRequiredService<TJob>());
    }

    private async Task<TResult> RunAsync<TJob, TResult>(Func<TJob, Task<TResult>> run) where TJob : notnull
    {
        using var scope = factory.Services.CreateScope();
        return await run(scope.ServiceProvider.GetRequiredService<TJob>());
    }

    private async Task<T> WithDbAsync<T>(Func<TalmidonDbContext, Task<T>> query)
    {
        using var scope = factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<TalmidonDbContext>());
    }

    private Task<Dictionary<Guid, DateTimeOffset?>> ReminderSentAtAsync(params Guid[] lessonIds) =>
        WithDbAsync(db => db.Lessons.IgnoreQueryFilters()
            .Where(l => lessonIds.Contains(l.Id))
            .ToDictionaryAsync(l => l.Id, l => l.ReminderSentAt));

    private Task<List<Lesson>> SeriesLessonsAsync(Guid seriesId) =>
        WithDbAsync(db => db.Lessons.IgnoreQueryFilters()
            .Where(l => l.SeriesId == seriesId)
            .OrderBy(l => l.StartTime)
            .ToListAsync());

    /// <summary>
    /// סדרה שעוד לא נוצר ממנה אף שיעור, כפי שהמשימה היומית רואה סדרה שהאופק שלה הגיע.
    /// בלי דילוג על חגים, כדי שהבדיקה לא תהיה תלויה בלוח השנה של השבועות הקרובים.
    /// </summary>
    private Task<Guid> AddSeriesAsync(Guid studentId, int occurrenceCount, bool isActive) =>
        WithDbAsync(async db =>
        {
            var student = await db.Students.IgnoreQueryFilters().SingleAsync(s => s.Id == studentId);
            var first = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(7);
            var series = new LessonSeries
            {
                Id = Guid.NewGuid(),
                TenantId = student.TenantId,
                StudentId = studentId,
                DayOfWeek = first.DayOfWeek,
                StartTimeOfDay = new TimeOnly(16, 0),
                DurationMinutes = 60,
                SeriesStartDate = first,
                OccurrenceCount = occurrenceCount,
                IsActive = isActive,
                SkipJewishHolidays = false,
                CreatedAt = DateTimeOffset.UtcNow
            };
            db.LessonSeries.Add(series);
            await db.SaveChangesAsync();
            return series.Id;
        });

    /// <summary>שיעור שהתקיים ועוד לא שולם — מה שתזכורת התשלום מחפשת.</summary>
    private async Task CreateOpenChargeAsync(Family family, decimal amount)
    {
        var lesson = await CreateLessonAsync(family.Teacher, family.StudentIds[0], TestHelpers.MiddayUtcIn(3));
        await WithDbAsync(db => db.Lessons.IgnoreQueryFilters()
            .Where(l => l.Id == lesson.Id)
            .ExecuteUpdateAsync(s => s
                .SetProperty(l => l.PaymentRequired, true)
                .SetProperty(l => l.Amount, amount)));
    }

    private static ErrorLogEntry NewLogEntry(string message, DateTimeOffset occurredAt) => new()
    {
        Id = Guid.NewGuid(),
        Reference = ErrorReference.New(),
        OccurredAt = occurredAt,
        Source = "job",
        Kind = "TestEntry",
        Message = message
    };

    private static async Task<LessonDto> CreateLessonAsync(HttpClient teacher, Guid studentId, DateTimeOffset start)
    {
        var response = await teacher.PostAsJsonAsync("/api/lessons", new
        {
            studentId,
            startTime = start,
            endTime = start.AddMinutes(45)
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<LessonDto>())!;
    }

    private async Task<Family> CreateFamilyAsync(string prefix, string[]? studentNames = null, int parents = 1)
    {
        studentNames ??= ["תלמידה בבדיקה"];
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, $"{prefix}T");

        var parentEmails = new List<string>();
        var parentIds = new List<Guid>();
        for (var i = 0; i < parents; i++)
        {
            var parentEmail = TestHelpers.UniqueEmail($"{prefix}P");
            var parentResponse = await teacher.PostAsJsonAsync("/api/parents", new
            {
                fullName = "הורה בדיקה",
                gender = (int?)null,
                email = parentEmail,
                phone = (string?)null
            });
            parentResponse.EnsureSuccessStatusCode();
            parentIds.Add((await parentResponse.Content.ReadFromJsonAsync<ParentDto>())!.Id);
            parentEmails.Add(parentEmail);
        }

        var studentIds = new List<Guid>();
        foreach (var name in studentNames)
        {
            var studentResponse = await teacher.PostAsJsonAsync("/api/students", new
            {
                fullName = name,
                gender = (int?)null,
                gradeLevel = (string?)null,
                birthDate = (string?)null,
                generalInfo = (string?)null,
                loginEmail = (string?)null,
                parentIds
            });
            studentResponse.EnsureSuccessStatusCode();
            studentIds.Add((await studentResponse.Content.ReadFromJsonAsync<StudentDetailDto>())!.Id);
        }

        return new Family(teacher, [.. studentIds], [.. parentEmails]);
    }

    private sealed record ParentDto(Guid Id, string FullName);
}
