using System.Reflection;
using Microsoft.AspNetCore.Identity;
using Talmidon.Infrastructure.Identity;

namespace Talmidon.Tests;

/// <summary>
/// הודעות השגיאה של Identity מוצגות כמו שהן בטופסי ההרשמה, איפוס הסיסמה וההזמנה. הודעה
/// שלא תורגמה מגיעה למסך באנגלית ("Passwords must have at least one digit"), באמצע ממשק
/// עברי. גרסה חדשה של Identity מוסיפה הודעות בלי להודיע, ולכן הבדיקה עוברת על כולן.
/// </summary>
public class HebrewIdentityErrorDescriberTests
{
    private static readonly MethodInfo[] Errors = typeof(IdentityErrorDescriber)
        .GetMethods(BindingFlags.Public | BindingFlags.Instance)
        .Where(m => m.IsVirtual && m.ReturnType == typeof(IdentityError))
        .ToArray();

    [Fact]
    public void EveryIdentityErrorHasAHebrewVersion()
    {
        var untranslated = Errors
            .Where(m => typeof(HebrewIdentityErrorDescriber).GetMethod(m.Name, ParameterTypes(m))!.DeclaringType
                        != typeof(HebrewIdentityErrorDescriber))
            .Select(m => m.Name)
            .ToList();

        Assert.Empty(untranslated);
    }

    [Fact]
    public void EachMessageIsHebrew_AndKeepsIdentitysCode()
    {
        var describer = new HebrewIdentityErrorDescriber();

        foreach (var method in Errors)
        {
            var error = (IdentityError)method.Invoke(describer, method.GetParameters().Select(Sample).ToArray())!;

            Assert.Equal(method.Name, error.Code);
            Assert.True(error.Description.Any(c => c is >= 'א' and <= 'ת'),
                $"{method.Name}: \"{error.Description}\" is not in Hebrew.");
        }
    }

    [Fact]
    public void PasswordRulesSayTheNumber()
    {
        var describer = new HebrewIdentityErrorDescriber();

        Assert.Contains("8", describer.PasswordTooShort(8).Description);
        Assert.Contains("3", describer.PasswordRequiresUniqueChars(3).Description);
    }

    private static Type[] ParameterTypes(MethodInfo method) => method.GetParameters().Select(p => p.ParameterType).ToArray();

    private static object? Sample(ParameterInfo parameter) =>
        parameter.ParameterType == typeof(int) ? 6 : "sample";
}
