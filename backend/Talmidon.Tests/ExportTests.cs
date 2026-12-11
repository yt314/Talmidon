using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Api.Contracts;
using Talmidon.Domain.Entities;
using Talmidon.Domain.Enums;
using Talmidon.Infrastructure.Data;
using Talmidon.Infrastructure.Export;

namespace Talmidon.Tests;

/// <summary>
/// ייצוא הנתונים. מה שנבדק כאן הוא לא הפורמט אלא ההבטחה: שמה שהמורה הכניסה יוצא
/// שלם, ושמורה אחת אינה מורידה את הנתונים של אחרת.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class ExportTests(TalmidonWebApplicationFactory factory)
{
    [Fact]
    public async Task TheStudentsFileHoldsTheStudentsAndTheirParents()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportStudents");

        var parent = await teacher.PostAsJsonAsync("/api/parents", new
        {
            fullName = "אמא של דנה", gender = (int?)null,
            email = TestHelpers.UniqueEmail("exportParent"), phone = "050-1234567"
        });
        parent.EnsureSuccessStatusCode();
        var parentDto = await parent.Content.ReadFromJsonAsync<ParentRef>();

        var created = await teacher.PostAsJsonAsync("/api/students", new
        {
            fullName = "דנה כהן", gender = (int?)null, gradeLevel = "כיתה ה'",
            birthDate = (string?)null, generalInfo = "מתקשה בשברים",
            loginEmail = (string?)null, parentIds = new[] { parentDto!.Id }
        });
        created.EnsureSuccessStatusCode();

        var csv = await ReadCsvAsync(teacher, "/api/export/students.csv");

        Assert.Contains("דנה כהן", csv);
        Assert.Contains("כיתה ה'", csv);
        Assert.Contains("אמא של דנה", csv);
        Assert.Contains("050-1234567", csv);
        Assert.Contains("מתקשה בשברים", csv);
    }

    [Fact]
    public async Task TheLessonsFileHoldsTheLessonsWithTheirStatus()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportLessons");
        var studentId = await AddStudentAsync(teacher, "תלמידה מיוצאת");

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TalmidonDbContext>();
            var tenantId = (await db.Students.IgnoreQueryFilters().FirstAsync(s => s.Id == studentId)).TenantId;
            db.Lessons.Add(new Lesson
            {
                Id = Guid.NewGuid(), TenantId = tenantId, StudentId = studentId,
                StartTime = new DateTimeOffset(2030, 5, 6, 14, 0, 0, TimeSpan.Zero),
                EndTime = new DateTimeOffset(2030, 5, 6, 15, 0, 0, TimeSpan.Zero),
                Status = LessonStatus.Completed, Origin = LessonOrigin.Teacher,
                PaymentRequired = true, Amount = 120
            });
            await db.SaveChangesAsync();
        }

        var csv = await ReadCsvAsync(teacher, "/api/export/lessons.csv");

        Assert.Contains("תלמידה מיוצאת", csv);
        Assert.Contains("06/05/2030", csv);
        Assert.Contains("התקיים", csv);
        Assert.Contains("120", csv);
    }

    /// <summary>
    /// הייצוא נשען על אותו מסנן דייר כמו כל שאילתה אחרת. זו הבדיקה שמוודאת שגם הנתיב
    /// הזה — שמחזיר קובץ ולא JSON — לא עוקף אותו.
    /// </summary>
    [Fact]
    public async Task OneTeacherNeverDownloadsAnothersStudents()
    {
        var first = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportMine");
        var second = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportHers");
        await AddStudentAsync(first, "תלמידה של הראשונה");

        var csv = await ReadCsvAsync(second, "/api/export/students.csv");

        Assert.DoesNotContain("תלמידה של הראשונה", csv);
    }

    [Fact]
    public async Task TheFileIsMarkedForDownloadAndOpensAsHebrew()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportHeaders");

        var response = await teacher.GetAsync("/api/export/students.csv");
        response.EnsureSuccessStatusCode();

        Assert.Equal("attachment", response.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("text/csv", response.Content.Headers.ContentType!.MediaType);

        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(Csv.Utf8Bom, bytes.Take(3));
    }

    [Fact]
    public async Task AParentCannotDownloadTheTeachersData()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportRole");
        await AddStudentAsync(teacher, "תלמידה");

        var anonymous = factory.CreateClient();
        var response = await anonymous.GetAsync("/api/export/students.csv");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    /// <summary>
    /// טווח תאריכים נספר בימים של ישראל: שיעור ב-00:30 בלילה שייך ליום שמתחיל, גם
    /// כשב-UTC הוא עדיין ביום הקודם. בלי זה, ייצוא של חודש מאבד או מוסיף שיעורי לילה.
    /// </summary>
    [Fact]
    public async Task TheLessonsFile_CountsItsDateRangeInIsraeliDays()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportRange");
        var studentId = await AddStudentAsync(teacher, "תלמידת לילה");
        // מאי 2030 הוא שעון קיץ: UTC+3
        await AddLessonsAsync(studentId,
            (new DateTimeOffset(2030, 5, 6, 20, 30, 0, TimeSpan.Zero), LessonStatus.Scheduled, LessonOrigin.Teacher, "late-on-the-6th"),
            (new DateTimeOffset(2030, 5, 6, 21, 30, 0, TimeSpan.Zero), LessonStatus.Scheduled, LessonOrigin.Teacher, "early-on-the-7th"),
            (new DateTimeOffset(2030, 5, 8, 12, 0, 0, TimeSpan.Zero), LessonStatus.Scheduled, LessonOrigin.Teacher, "on-the-8th"));

        var day = await ReadCsvAsync(teacher, "/api/export/lessons.csv?from=2030-05-07&to=2030-05-07");
        var fromOnly = await ReadCsvAsync(teacher, "/api/export/lessons.csv?from=2030-05-07");
        var toOnly = await ReadCsvAsync(teacher, "/api/export/lessons.csv?to=2030-05-06");

        Assert.DoesNotContain("late-on-the-6th", day);
        Assert.Contains("early-on-the-7th", day);
        Assert.Contains("07/05/2030", day);
        Assert.DoesNotContain("on-the-8th", day);
        Assert.Contains("on-the-8th", fromOnly);
        Assert.DoesNotContain("late-on-the-6th", fromOnly);
        Assert.Contains("late-on-the-6th", toOnly);
        Assert.DoesNotContain("early-on-the-7th", toOnly);
    }

    /// <summary>הקובץ נקרא בגיליון בידי המורה, ולכן כל סטטוס וכל מקור יוצאים במילים ולא כמספר או כשם באנגלית.</summary>
    [Fact]
    public async Task EveryStatusAndOrigin_IsWrittenInHebrew()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportLabels");
        var studentId = await AddStudentAsync(teacher, "תלמידה עם היסטוריה");
        var at = new DateTimeOffset(2030, 6, 2, 12, 0, 0, TimeSpan.Zero);
        var expected = new (LessonStatus Status, LessonOrigin Origin, string StatusLabel, string OriginLabel)[]
        {
            (LessonStatus.Requested, LessonOrigin.Parent, "ממתין לאישור", "הורה"),
            (LessonStatus.Scheduled, LessonOrigin.Teacher, "מתוזמן", "המורה"),
            (LessonStatus.Completed, LessonOrigin.Student, "התקיים", "תלמידה"),
            (LessonStatus.Cancelled, LessonOrigin.Teacher, "בוטל", "המורה"),
            (LessonStatus.Declined, LessonOrigin.Student, "נדחה", "תלמידה"),
            (LessonStatus.NoShow, LessonOrigin.Teacher, "לא הגיעה", "המורה"),
        };
        await AddLessonsAsync(studentId, expected
            .Select((e, i) => (at.AddDays(i), e.Status, e.Origin, $"row-{e.Status}"))
            .ToArray());

        var lines = (await ReadCsvAsync(teacher, "/api/export/lessons.csv")).Split('\n');

        foreach (var e in expected)
        {
            var cells = lines.Single(l => l.Contains($"row-{e.Status}")).Split(',');
            Assert.Contains(e.StatusLabel, cells);
            Assert.Contains(e.OriginLabel, cells);
        }
    }

    [Fact]
    public async Task ThePaymentsFile_KeepsToTheDatesAsked_IncludingBothEnds()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportPayments");
        var parent = await teacher.PostAsJsonAsync("/api/parents", new
        {
            fullName = "הורה משלם", email = TestHelpers.UniqueEmail("exportPayer")
        });
        parent.EnsureSuccessStatusCode();
        var parentId = (await parent.Content.ReadFromJsonAsync<ParentRef>())!.Id;

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<TalmidonDbContext>();
            var tenantId = (await db.Parents.IgnoreQueryFilters().FirstAsync(p => p.Id == parentId)).TenantId;
            foreach (var (day, note) in new[] { (1, "paid-1st"), (10, "paid-10th"), (31, "paid-31st") })
            {
                db.Payments.Add(new Payment
                {
                    Id = Guid.NewGuid(), TenantId = tenantId, ParentId = parentId,
                    Amount = 100 + day, PaidDate = new DateOnly(2030, 3, day), Method = "מזומן", Note = note
                });
            }
            await db.SaveChangesAsync();
        }

        var range = await ReadCsvAsync(teacher, "/api/export/payments.csv?from=2030-03-10&to=2030-03-31");
        var all = await ReadCsvAsync(teacher, "/api/export/payments.csv");

        Assert.DoesNotContain("paid-1st", range);
        Assert.Contains("paid-10th", range);
        Assert.Contains("paid-31st", range);
        Assert.Contains("הורה משלם", range);
        Assert.Contains("paid-1st", all);
    }

    /// <summary>קובץ של טווח נקרא על שם הטווח, כדי שדוח שנתי יזוהה בתיקייה גם שנה אחרי שירד.</summary>
    [Theory]
    [InlineData("?from=2025-01-01&to=2025-12-31", "talmidon-payments-2025-01-01_2025-12-31.csv", "2025-01-01 עד 2025-12-31")]
    [InlineData("?from=2025-01-01", "talmidon-payments-from-2025-01-01.csv", "מ-2025-01-01")]
    [InlineData("?to=2025-12-31", "talmidon-payments-to-2025-12-31.csv", "עד 2025-12-31")]
    public async Task AFileForARange_IsNamedAfterTheRange(string query, string asciiName, string hebrewRange)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportName");

        var response = await teacher.GetAsync($"/api/export/payments.csv{query}");

        response.EnsureSuccessStatusCode();
        var disposition = response.Content.Headers.ContentDisposition!;
        Assert.Equal(asciiName, disposition.FileName!.Trim('"'));
        Assert.Equal($"תלמידון - תשלומים - {hebrewRange}.csv", disposition.FileNameStar);
    }

    /// <summary>
    /// האתר והשרת בכתובות שונות. בלי שהשרת יחשוף את Content-Disposition, הדפדפן מסתיר
    /// אותו מהקוד, וכל קובץ נשמר בשם ברירת המחדל במקום בשם שהשרת נתן לו.
    /// </summary>
    [Fact]
    public async Task TheSiteCanReadTheFileName_FromAnotherOrigin()
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, "exportCors");
        var request = new HttpRequestMessage(HttpMethod.Get, "/api/export/students.csv");
        request.Headers.Add("Origin", "https://talmidon.vercel.app");

        var response = await teacher.SendAsync(request);

        response.EnsureSuccessStatusCode();
        Assert.Equal("https://talmidon.vercel.app", response.Headers.GetValues("Access-Control-Allow-Origin").Single());
        Assert.Contains("Content-Disposition", response.Headers.GetValues("Access-Control-Expose-Headers").Single());
    }

    private async Task AddLessonsAsync(
        Guid studentId, params (DateTimeOffset Start, LessonStatus Status, LessonOrigin Origin, string Homework)[] lessons)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TalmidonDbContext>();
        var tenantId = (await db.Students.IgnoreQueryFilters().FirstAsync(s => s.Id == studentId)).TenantId;
        foreach (var l in lessons)
        {
            db.Lessons.Add(new Lesson
            {
                Id = Guid.NewGuid(), TenantId = tenantId, StudentId = studentId,
                StartTime = l.Start, EndTime = l.Start.AddMinutes(45),
                Status = l.Status, Origin = l.Origin, Homework = l.Homework
            });
        }
        await db.SaveChangesAsync();
    }

    private static async Task<string> ReadCsvAsync(HttpClient client, string url)
    {
        var response = await client.GetAsync(url);
        response.EnsureSuccessStatusCode();
        return Encoding.UTF8.GetString(await response.Content.ReadAsByteArrayAsync());
    }

    private static async Task<Guid> AddStudentAsync(HttpClient teacher, string name)
    {
        var response = await teacher.PostAsJsonAsync("/api/students", new
        {
            fullName = name, gender = (int?)null, gradeLevel = (string?)null,
            birthDate = (string?)null, generalInfo = (string?)null,
            loginEmail = (string?)null, parentIds = Array.Empty<Guid>()
        });
        response.EnsureSuccessStatusCode();
        var student = await response.Content.ReadFromJsonAsync<StudentDetailDto>();
        return student!.Id;
    }

    private record ParentRef(Guid Id);
}
