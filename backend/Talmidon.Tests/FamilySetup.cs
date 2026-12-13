using System.Net.Http.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Infrastructure.Identity;

namespace Talmidon.Tests;

/// <summary>
/// מורה, הורה אחד וכמה ילדים משותפים, כשההורה והילד הראשון מחוברים. הסיסמאות נוצרות
/// בזמן הריצה, כדי שלא יישב בקוד שום מחרוזת שנראית כמו סיסמה.
/// </summary>
public sealed record Family(
    HttpClient Teacher, HttpClient Parent, Guid ParentId, HttpClient Student, IReadOnlyList<Guid> StudentIds)
{
    public Guid StudentId => StudentIds[0];

    public static async Task<Family> CreateAsync(
        TalmidonWebApplicationFactory factory, string prefix, int children = 1)
    {
        var teacher = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, $"{prefix}T");

        var parentEmail = TestHelpers.UniqueEmail($"{prefix}P");
        var parentResponse = await teacher.PostAsJsonAsync("/api/parents", new
        {
            fullName = "הורה בדיקה", gender = (int?)null, email = parentEmail, phone = (string?)null
        });
        parentResponse.EnsureSuccessStatusCode();
        var parentId = (await parentResponse.Content.ReadFromJsonAsync<IdOnly>())!.Id;

        var studentEmail = TestHelpers.UniqueEmail($"{prefix}S");
        var studentIds = new List<Guid>();
        for (var i = 0; i < children; i++)
        {
            var response = await teacher.PostAsJsonAsync("/api/students", new
            {
                fullName = $"ילד {i + 1}", gender = (int?)null, gradeLevel = (string?)null,
                birthDate = (string?)null, generalInfo = (string?)null,
                loginEmail = i == 0 ? studentEmail : null, parentIds = new[] { parentId }
            });
            response.EnsureSuccessStatusCode();
            studentIds.Add((await response.Content.ReadFromJsonAsync<IdOnly>())!.Id);
        }

        var parent = await SignInAsync(factory, parentEmail);
        var student = await SignInAsync(factory, studentEmail);
        return new Family(teacher, parent, parentId, student, studentIds);
    }

    public async Task<Guid> AddLessonAsync(Guid studentId, DateTimeOffset start, int minutes = 45)
    {
        var response = await Teacher.PostAsJsonAsync("/api/lessons", new
        {
            studentId, startTime = start, endTime = start.AddMinutes(minutes)
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdOnly>())!.Id;
    }

    public async Task<Guid> AddNoteAsync(Guid studentId, string content, bool visibleToStudent = true)
    {
        var response = await Teacher.PostAsJsonAsync("/api/notes", new
        {
            studentId, lessonId = (Guid?)null, content, visibleToStudent, visibleToParent = true
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IdOnly>())!.Id;
    }

    /// <summary>קובעת סיסמה למשתמש מוזמן ומחזירה קליינט מחובר כמותו.</summary>
    private static async Task<HttpClient> SignInAsync(TalmidonWebApplicationFactory factory, string email)
    {
        var password = $"Pw{Guid.NewGuid():N}";
        using (var scope = factory.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = await users.FindByEmailAsync(email)
                ?? throw new InvalidOperationException($"Invited user {email} not found.");
            var token = await users.GeneratePasswordResetTokenAsync(user);
            var result = await users.ResetPasswordAsync(user, token, password);
            if (!result.Succeeded)
                throw new InvalidOperationException(string.Join("; ", result.Errors.Select(e => e.Description)));
            user.EmailConfirmed = true;
            await users.UpdateAsync(user);
        }

        var accessToken = await TestHelpers.LoginAsync(factory.CreateClient(), email, password);
        return TestHelpers.AuthorizedClient(factory, accessToken);
    }

    private sealed record IdOnly(Guid Id);
}
