using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Talmidon.Api.Services;
using Talmidon.Domain.Common;
using Talmidon.Infrastructure.Auth;
using Talmidon.Infrastructure.Export;

namespace Talmidon.Api.Controllers;

/// <summary>ייצוא הנתונים של המורה כקובץ CSV — הטבלאות עצמן ב-<see cref="ExportService"/>.</summary>
[ApiController]
[Authorize(Roles = Roles.Teacher)]
[Route("api/export")]
public class ExportController(ExportService export) : ControllerBase
{
    [HttpGet("students.csv")]
    public async Task<IActionResult> Students() => CsvFile(await export.StudentsAsync());

    [HttpGet("lessons.csv")]
    public async Task<IActionResult> Lessons([FromQuery] DateOnly? from, [FromQuery] DateOnly? to) =>
        CsvFile(await export.LessonsAsync(from, to), from, to);

    [HttpGet("payments.csv")]
    public async Task<IActionResult> Payments([FromQuery] DateOnly? from, [FromQuery] DateOnly? to) =>
        CsvFile(await export.PaymentsAsync(from, to), from, to);

    /// <summary>
    /// שם הקובץ נשלח גם כ-ASCII וגם מקודד: שם בעברית ב-filename הרגיל נשבר אצל חלק
    /// מהדפדפנים, ו-filename* הוא מה שמי שתומך בו קורא.
    ///
    /// קובץ של טווח נקרא על שם הטווח, ולא על שם היום שבו ירד: דוח של 2025 שנשמר בדצמבר
    /// 2026 צריך להיראות בתיקייה כמו דוח של 2025.
    /// </summary>
    private FileContentResult CsvFile(ExportTable table, DateOnly? from = null, DateOnly? to = null)
    {
        var (stamp, prettyStamp) = (from?.ToString("yyyy-MM-dd"), to?.ToString("yyyy-MM-dd")) switch
        {
            (string f, string t) => ($"{f}_{t}", $"{f} עד {t}"),
            (string f, null) => ($"from-{f}", $"מ-{f}"),
            (null, string t) => ($"to-{t}", $"עד {t}"),
            _ => (AppTimeZone.Today.ToString("yyyy-MM-dd"), AppTimeZone.Today.ToString("yyyy-MM-dd"))
        };
        var fileName = $"talmidon-{Ascii(table.Name)}-{stamp}.csv";
        var pretty = Uri.EscapeDataString($"תלמידון - {table.Name} - {prettyStamp}.csv");

        Response.Headers.ContentDisposition = $"attachment; filename=\"{fileName}\"; filename*=UTF-8''{pretty}";
        return File(Csv.Build(table.Headers, table.Rows), "text/csv; charset=utf-8");
    }

    private static string Ascii(string name) => name switch
    {
        "תלמידות" => "students",
        "שיעורים" => "lessons",
        "תשלומים" => "payments",
        _ => "export"
    };
}
