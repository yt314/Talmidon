using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Domain.Entities;
using Talmidon.Domain.Enums;
using Talmidon.Infrastructure.Data;

namespace Talmidon.Tests;

/// <summary>
/// תיבת הפניות של המורה: רשימה לפי מצב, מונה החדשות שבתפריט, סימון טיפול ומחיקה.
/// פנייה מכילה שם וטלפון של אדם, ולכן גם נבדק שמורה אחרת אינה יכולה לגעת בה.
/// </summary>
[Collection(IntegrationTestCollection.Name)]
public class ContactRequestInboxTests(TalmidonWebApplicationFactory factory)
{
    [Fact]
    public async Task TheList_IsNewestFirst_AndFiltersByStatus()
    {
        var (teacher, tenantId) = await TeacherAsync("inboxList");
        var oldest = await SeedAsync(tenantId, "ותיקה", ContactRequestStatus.Closed, minutesAgo: 30);
        var handled = await SeedAsync(tenantId, "בטיפול", ContactRequestStatus.Handled, minutesAgo: 20);
        var newest = await SeedAsync(tenantId, "חדשה", ContactRequestStatus.New, minutesAgo: 10);

        Assert.Equal([newest, handled, oldest], await IdsAsync(teacher, "/api/contact-requests"));
        Assert.Equal([newest], await IdsAsync(teacher, "/api/contact-requests?status=0"));
        Assert.Equal([handled], await IdsAsync(teacher, "/api/contact-requests?status=1"));
        Assert.Equal([oldest], await IdsAsync(teacher, "/api/contact-requests?status=2"));
    }

    /// <summary>המונה בתפריט סופר רק את מה שעוד לא נגעו בו, ויורד כשמסמנים פנייה כמטופלת.</summary>
    [Fact]
    public async Task MarkingARequestHandled_TakesItOffTheNewCount()
    {
        var (teacher, tenantId) = await TeacherAsync("inboxCount");
        var first = await SeedAsync(tenantId, "ראשונה", ContactRequestStatus.New);
        await SeedAsync(tenantId, "שנייה", ContactRequestStatus.New);
        await SeedAsync(tenantId, "סגורה", ContactRequestStatus.Closed);
        Assert.Equal(2, await teacher.GetFromJsonAsync<int>("/api/contact-requests/new-count"));

        var response = await teacher.PutAsJsonAsync($"/api/contact-requests/{first}/status", new { status = 1 });

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(1, await teacher.GetFromJsonAsync<int>("/api/contact-requests/new-count"));
        Assert.Equal(1, (await teacher.GetFromJsonAsync<Row>($"/api/contact-requests/{first}"))!.Status);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(3)]
    public async Task AStatusThatDoesNotExist_IsRejected_AndNothingChanges(int status)
    {
        var (teacher, tenantId) = await TeacherAsync("inboxBadStatus");
        var id = await SeedAsync(tenantId, "פונה", ContactRequestStatus.New);

        var response = await teacher.PutAsJsonAsync($"/api/contact-requests/{id}/status", new { status });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ContactRequestStatus.New, await StatusInDbAsync(id));
    }

    [Fact]
    public async Task ADeletedRequest_IsGone_AndCannotBeChangedOrDeletedAgain()
    {
        var (teacher, tenantId) = await TeacherAsync("inboxDelete");
        var id = await SeedAsync(tenantId, "תימחק", ContactRequestStatus.New);

        Assert.Equal(HttpStatusCode.NoContent, (await teacher.DeleteAsync($"/api/contact-requests/{id}")).StatusCode);

        Assert.Equal(HttpStatusCode.NotFound, (await teacher.GetAsync($"/api/contact-requests/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await teacher.DeleteAsync($"/api/contact-requests/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await teacher.PutAsJsonAsync($"/api/contact-requests/{id}/status", new { status = 1 })).StatusCode);
        Assert.Empty(await IdsAsync(teacher, "/api/contact-requests"));
    }

    /// <summary>מזהה מנוחש של פנייה של מורה אחרת: 404 כמו לפנייה שלא קיימת, והפנייה נשארת כפי שהייתה.</summary>
    [Fact]
    public async Task AnotherTeacher_CannotSeeChangeOrDeleteTheRequest()
    {
        var (_, ownerId) = await TeacherAsync("inboxOwner");
        var (stranger, _) = await TeacherAsync("inboxStranger");
        var id = await SeedAsync(ownerId, "של אחרת", ContactRequestStatus.New);

        Assert.Empty(await IdsAsync(stranger, "/api/contact-requests"));
        Assert.Equal(0, await stranger.GetFromJsonAsync<int>("/api/contact-requests/new-count"));
        Assert.Equal(HttpStatusCode.NotFound,
            (await stranger.PutAsJsonAsync($"/api/contact-requests/{id}/status", new { status = 2 })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteAsync($"/api/contact-requests/{id}")).StatusCode);

        Assert.Equal(ContactRequestStatus.New, await StatusInDbAsync(id));
    }

    [Fact]
    public async Task TheInbox_IsClosedToAnyoneNotSignedIn()
    {
        var anonymous = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/contact-requests")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/contact-requests/new-count")).StatusCode);
    }

    // ----- עזר -----

    private async Task<(HttpClient Client, Guid TenantId)> TeacherAsync(string prefix)
    {
        var client = await TestHelpers.CreateAuthorizedTeacherClientAsync(factory, prefix);
        var id = (await client.GetFromJsonAsync<Row>("/api/teachers/me"))!.Id;
        return (client, id);
    }

    /// <summary>פנייה נכתבת ישירות, כמו שהנתיב הציבורי עושה, בלי לעבור דרך מגביל הקצב שלו.</summary>
    private async Task<Guid> SeedAsync(Guid tenantId, string fullName, ContactRequestStatus status, int minutesAgo = 0)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TalmidonDbContext>();
        var contact = new ContactRequest
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            FullName = fullName,
            Phone = "050-0000000",
            Message = "האם יש מקום?",
            Status = status,
            CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-minutesAgo)
        };
        db.ContactRequests.Add(contact);
        await db.SaveChangesAsync();
        return contact.Id;
    }

    private async Task<ContactRequestStatus> StatusInDbAsync(Guid id)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TalmidonDbContext>();
        return await db.ContactRequests.IgnoreQueryFilters().Where(c => c.Id == id).Select(c => c.Status).SingleAsync();
    }

    private static async Task<List<Guid>> IdsAsync(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<List<Row>>(url))!.Select(r => r.Id).ToList();

    private sealed record Row(Guid Id, int Status = 0);
}
