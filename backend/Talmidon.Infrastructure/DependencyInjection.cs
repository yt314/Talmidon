using Hangfire;
using Hangfire.PostgreSql;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Talmidon.Infrastructure.Auth;
using Talmidon.Infrastructure.BackgroundJobs;
using Talmidon.Infrastructure.Data;
using Talmidon.Infrastructure.Diagnostics;
using Talmidon.Infrastructure.Email;
using Talmidon.Infrastructure.Identity;
using Talmidon.Infrastructure.Multitenancy;
using Talmidon.Infrastructure.Scheduling;
using Talmidon.Infrastructure.Ai;

namespace Talmidon.Infrastructure;

public static class DependencyInjection
{
    /// <summary>
    /// רושם את שכבת התשתית: DbContext (PostgreSQL), Identity, שירות טוקנים, שולח מיילים,
    /// וספק דייר ברירת מחדל. ה-API מחליף את ספק הדייר בקריאה מתוך ה-JWT (HttpContext).
    /// </summary>
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        var envConnectionString = Environment.GetEnvironmentVariable("DB_CONNECTION_STRING");

        var connectionString = !string.IsNullOrWhiteSpace(envConnectionString)
            ? envConnectionString
            : configuration.GetConnectionString("Default")
                ?? throw new InvalidOperationException(
                    "Connection string 'Default' is not configured. Set DB_CONNECTION_STRING in production, " +
                    "or define ConnectionStrings:Default in appsettings.json/appsettings.Development.json.");

        services.AddDbContext<TalmidonDbContext>(options =>
            options
                .UseNpgsql(connectionString)
                .ConfigureWarnings(w => w.Ignore(
                    CoreEventId.PossibleIncorrectRequiredNavigationWithQueryFilterInteractionWarning)));

        services.AddScoped<ICurrentTenant, NullCurrentTenant>();

        // יומן תקלות: נקרא ממסך הניהול, כי יומן ספק האירוח אינו נגיש מתוך המוצר
        services.AddScoped<IErrorLog, ErrorLog>();

        // הגדרות
        services.Configure<JwtSettings>(configuration.GetSection("Jwt"));
        services.Configure<EmailSettings>(configuration.GetSection("Email"));
        services.Configure<SendGridSettings>(configuration.GetSection("SendGrid"));
        services.Configure<BrevoSettings>(configuration.GetSection("Brevo"));

        // שירותי אימות
        services.AddScoped<ITokenService, TokenService>();

        // שליחת מייל: Brevo/SendGrid Web API כש-ApiKey מתאים מוגדר (פרודקשן, דרך משתנה הסביבה
        // Brevo__ApiKey או SendGrid__ApiKey), אחרת SMTP מול Mailpit (ברירת המחדל בפיתוח/בדיקות).
        // חשוב: פלטפורמות כמו Render חוסמות SMTP יוצא — שם חובה להשתמש ב-Web API ולא ב-SMTP.
        var brevoApiKey = configuration["Brevo:ApiKey"];
        var sendGridApiKey = configuration["SendGrid:ApiKey"];
        if (!string.IsNullOrWhiteSpace(brevoApiKey))
            services.AddHttpClient<IEmailSender, BrevoEmailSender>();
        else if (!string.IsNullOrWhiteSpace(sendGridApiKey))
            services.AddScoped<IEmailSender, SendGridEmailSender>();
        else
            services.AddScoped<IEmailSender, SmtpEmailSender>();

        services.AddSingleton<AppLinks>();
        services.AddScoped<IAccountProvisioning, AccountProvisioning>();
        // בניית מערכי שיעור — ראו LessonPlannerSelection לסדר ההעדפה.
        var chosen = LessonPlannerSelection.Choose(
            configuration["Ai:Gemini:ApiKey"] ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY"),
            configuration["Anthropic:ApiKey"] ?? Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY"),
            configuration["Ai:Provider"] ?? Environment.GetEnvironmentVariable("AI_PROVIDER"));

        switch (chosen)
        {
            case LessonPlannerProvider.Gemini:
                // הזיכרון של המודל שנבחר חייב לשרוד בין בקשות; ה-planner עצמו נוצר מחדש בכל אחת
                services.AddSingleton<GeminiModelResolver>();
                services.AddHttpClient<ILessonPlanner, GeminiLessonPlanner>();
                break;
            case LessonPlannerProvider.Anthropic:
                // מגבלת הזמן של ה-SDK היא שקובעת: מערך עם חשיבה יכול להימשך יותר מ-100 השניות
                // שמוגדרות כברירת מחדל ב-HttpClient
                services.AddHttpClient<ILessonPlanner, AnthropicLessonPlanner>(
                    http => http.Timeout = Timeout.InfiniteTimeSpan);
                break;
            default:
                services.AddScoped<ILessonPlanner, UnavailableLessonPlanner>();
                break;
        }

        // Identity (ללא קוקיז — API מבוסס טוקנים)
        services.AddIdentityCore<ApplicationUser>(options =>
            {
                options.User.RequireUniqueEmail = true;
                options.SignIn.RequireConfirmedEmail = true;
                options.Password.RequiredLength = 8;
                options.Password.RequireNonAlphanumeric = false;
                options.Lockout.AllowedForNewUsers = true;
                options.Lockout.MaxFailedAccessAttempts = 5;
                options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
            })
            .AddRoles<IdentityRole>()
            .AddEntityFrameworkStores<TalmidonDbContext>()
            .AddSignInManager()
            .AddDefaultTokenProviders()
            .AddErrorDescriber<HebrewIdentityErrorDescriber>();

        // תוקף קצר יותר לאסימוני אימות מייל (ברירת מחדל של Identity היא יממה)
        services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromHours(6));

        // עבודת רקע: תזכורת תשלום חודשית, וייצור מתגלגל של שיעורים מסדרות חוזרות (Hangfire, אחסון על אותו Postgres)
        services.AddScoped<MonthlyPaymentReminderJob>();
        services.AddScoped<LessonReminderJob>();
        services.AddScoped<LessonSeriesGenerator>();
        services.AddScoped<LessonSeriesGenerationJob>();
        services.AddScoped<ErrorLogCleanupJob>();
        services.AddHangfire(config => config
            .SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
            .UseSimpleAssemblyNameTypeSerializer()
            .UseRecommendedSerializerSettings()
            .UsePostgreSqlStorage(o => o.UseNpgsqlConnection(connectionString)));
        services.AddHangfireServer();

        return services;
    }
}
