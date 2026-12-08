using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Talmidon.Domain.Entities;
using Talmidon.Domain.Enums;
using Talmidon.Infrastructure.Data;
using Talmidon.Infrastructure.Diagnostics;
using Talmidon.Infrastructure.Email;

namespace Talmidon.Infrastructure.BackgroundJobs;

/// <summary>
/// שולח להורים תזכורת על שיעורים מתוזמנים ב-24 השעות הקרובות. רץ בתדירות שעתית (Hangfire),
/// ומסמן כל שיעור שהתזכורת עליו יצאה כ"נשלחה תזכורת" כדי למנוע כפילות. סורק את כל הדיירים
/// (אין הקשר דייר בעבודת רקע).
/// </summary>
public class LessonReminderJob(
    TalmidonDbContext db, IEmailSender emailSender, AppLinks links, IErrorLog errorLog, ILogger<LessonReminderJob> logger)
{
    /// <summary>חלון התזכורת: שיעורים שמתחילים עד 24 שעות קדימה.</summary>
    private static readonly TimeSpan ReminderHorizon = TimeSpan.FromHours(24);

    public Task<int> RunForAllTenantsAsync() =>
        errorLog.RecordFailuresAsync("lesson-reminders", () => RunCoreAsync());

    private async Task<int> RunCoreAsync()
    {
        var now = DateTimeOffset.UtcNow;
        var horizon = now.Add(ReminderHorizon);

        var lessons = db.Lessons.IgnoreQueryFilters();
        var studentParents = db.StudentParents.IgnoreQueryFilters();

        var due = await lessons
            .Where(l => l.Status == LessonStatus.Scheduled
                && l.ReminderSentAt == null
                && l.StartTime > now
                && l.StartTime <= horizon)
            .Select(l => new { l.Id, l.StudentId, StudentName = l.Student.FullName, l.StartTime })
            .ToListAsync();

        if (due.Count == 0) return 0;

        var studentIds = due.Select(d => d.StudentId).Distinct().ToList();
        var parentLinks = await studentParents
            .Where(sp => studentIds.Contains(sp.StudentId))
            .Select(sp => new { sp.StudentId, sp.Parent })
            .ToListAsync();

        var parentsByStudent = parentLinks
            .GroupBy(x => x.StudentId)
            .ToDictionary(g => g.Key, g => g.Select(x => x.Parent).ToList());

        // ריכוז לפי הורה — מייל אחד עם כל השיעורים הקרובים
        var byParent = new Dictionary<Guid, (Parent Parent, List<(string StudentName, DateTimeOffset StartTime)> Items)>();
        foreach (var d in due)
        {
            if (!parentsByStudent.TryGetValue(d.StudentId, out var parents)) continue;
            foreach (var parent in parents)
            {
                if (!byParent.TryGetValue(parent.Id, out var entry))
                {
                    entry = (parent, new List<(string, DateTimeOffset)>());
                    byParent[parent.Id] = entry;
                }
                entry.Items.Add((d.StudentName, d.StartTime));
            }
        }

        var sent = 0;
        var failedParents = new HashSet<Guid>();
        foreach (var (parent, items) in byParent.Values)
        {
            var ordered = items.OrderBy(i => i.StartTime).ToList();
            var subject = EmailSubjects.LessonReminder(ordered);
            var lines = ordered
                .Select(i => $"{i.StudentName} — {EmailTime.LongDateAndTime(i.StartTime)}")
                .ToList();
            var html = EmailLayout.Render(new EmailMessage(
                "תזכורת לשיעורים הקרובים",
                Greeting: $"שלום {parent.FullName},",
                Intro: "אלה השיעורים הקרובים:",
                Items: lines,
                ActionLabel: "לצפייה ביומן",
                ActionUrl: links.ParentLessons));

            try
            {
                await emailSender.SendAsync(parent.Email, subject, html);
                sent++;
            }
            catch (Exception ex)
            {
                // תזכורת שלא יצאה היא תקלה שקטה לגמרי: אין מי שרואה אותה חוץ מהיומן.
                await errorLog.RecordAsync(ex, new ErrorOrigin { Source = "job", Path = "lesson-reminders/send" });
                failedParents.Add(parent.Id);
            }
        }

        // מסמנים כ"נשלחה תזכורת" כל שיעור שלפחות הורה אחד שלו קיבל עליו מייל (או שאין לו
        // הורים, ואין למי לשלוח). שיעור שכל השליחות עליו נכשלו נשאר בלי סימון, והריצה של השעה
        // הבאה תנסה שוב — אחרת תקלה של שעה בשרת הדואר הייתה מוחקת את התזכורות של אותה שעה
        // לתמיד. הניסיונות נגמרים לבד כשהשיעור מתחיל ויוצא מהחלון. הורה אחד שכתובתו נכשלה
        // לא מעכב את הסימון, כדי שההורה השני לא יקבל את אותה תזכורת בכל שעה.
        var dueIds = due
            .Where(d => !parentsByStudent.TryGetValue(d.StudentId, out var parents)
                || parents.Any(p => !failedParents.Contains(p.Id)))
            .Select(d => d.Id)
            .ToList();
        await lessons
            .Where(l => dueIds.Contains(l.Id))
            .ExecuteUpdateAsync(s => s.SetProperty(l => l.ReminderSentAt, now));

        logger.LogInformation(
            "Lesson reminders: sent {Sent} emails for {Count} lessons; {Retry} lessons left for the next run.",
            sent, due.Count, due.Count - dueIds.Count);
        return sent;
    }
}
