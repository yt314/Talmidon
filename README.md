# Talmidon 🎓

**Talmidon** is a multi-tenant SaaS platform for private tutors — each tutor independently
manages her own students, lesson schedule, pedagogical notes, and payments, with a public,
login-free directory sitting on top so prospective students can discover tutors and reach out.

[![CI](https://github.com/yt314/Talmidon/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/yt314/Talmidon/actions/workflows/ci.yml)
![.NET](https://img.shields.io/badge/.NET-10-512BD4?logo=dotnet&logoColor=white)
![Angular](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![PrimeNG](https://img.shields.io/badge/PrimeNG-custom%20preset-06B6D4)
![License](https://img.shields.io/badge/license-proprietary-lightgrey)


[![Talmidon — the public tutor library](docs/images/library.png)](docs/images/library.png)

---

## Overview

A tutor signs up on her own, adds her students and their parents, and gets full,
tenant-isolated control over her practice: scheduling, per-lesson billing, and
pedagogical tracking. Parents and students each get a scoped, read-mostly view of
exactly what concerns them — nothing more.

| Role | Access |
|---|---|
| **Visitor** (no login) | Public tutor library — browse tutors, filter by subject and city, view a profile, send a contact request |
| **Teacher** | Full control of her own students, calendar, notes, payments, reports, messages, and public profile |
| **Parent** | Their children's schedule (with lesson request / reschedule / cancel), visible notes, study materials, full payment status, and a message thread with the tutor |
| **Student** | Their own schedule, the notes explicitly shared with them, study materials, practice games, and a message thread — no payment visibility |
| **Admin** | A deliberately minimal platform-maintenance role: list tutors across tenants, lock/unlock an account, curate the subject suggestions, read site feedback |

## Features

### Teaching practice

- **Student management** — student cards, linked parents, login provisioning, profile photos
  (cropped and resized in the browser before upload), and a keyboard-driven quick search
  (`Ctrl/⌘+K`) over students and screens
- **Pedagogical notes** — per-note visibility toggles (student / parent), with a server-enforced
  rule that anything visible to the student is automatically visible to the parent
- **Lesson calendar** — a FullCalendar-based schedule: create / reschedule / delete lessons, mark
  a lesson complete with billing and homework, record a no-show, and approve or decline
  parent- and student-submitted requests
- **Recurring lessons** — a weekly series ("every Tuesday 16:00–17:00") that ends after N lessons,
  on a date, or never. The series is only a rule: it generates ordinary, independent lessons over
  a rolling 8-week horizon (a daily background job rolls it forward), so editing or cancelling one
  week never touches the rest
- **Jewish-calendar awareness** — series generation skips festivals, chol hamoed and festival eves
  by default (Israeli practice — one day of yom tov), using .NET's `HebrewCalendar` so leap years
  and Adar I/II are handled correctly. The skip reason is surfaced rather than silently applied
- **Personal calendar events** — non-lesson entries (a meeting, a blocked day, an all-day event)
  kept as their own entity so they never leak into billing, reports, or a parent's portal
- **Availability windows** — a weekly working-hours grid that highlights the calendar and warns
  when a lesson is scheduled outside it
- **Study materials** — a tutor attaches links (a practice sheet, an explainer video, a Drive
  folder) to a student; the student and their parents each get a materials screen of their own.
  Unlike a pedagogical note, a material is shared by definition and carries no visibility flags

### Money and reporting

- **Per-lesson billing** — no monthly subscriptions; a tutor marks a lesson billable on
  completion, batches open charges by parent into a payment, and the system emails a
  confirmation automatically
- **Payment reminders** — a monthly background job emails every parent with open charges,
  grouped by child; the same job is behind the tutor's manual "send now" button, scoped to her
  own tenant only
- **Lesson reminders** — an hourly job emails parents about lessons starting within 24 hours,
  marking each lesson so a reminder is never sent twice; one that fails to send is tried again the
  next hour
- **Reports** — monthly income (lessons held, charged / paid / outstanding, broken down per
  student) and attendance (completed, cancelled, no-shows, hours, missed percentage), each
  exportable to CSV with a UTF-8 BOM so Excel opens Hebrew correctly

### Communication

- **Messages** — one threaded inbox for the tutor covering everything that used to be three
  separate things: a student reaching out, a reply to a note, and a message the tutor initiates.
  Students and parents each see only their own thread; unread state is tracked in both directions
- **Notification center** — lesson requests, change requests, contact requests and new messages,
  each with a deep link into the relevant screen
- **Contact requests** — enquiries arriving from the public library, with a handling status
  (new / handled / closed) and a pending-count badge
- **WhatsApp and email shortcuts** — `wa.me` links built from Israeli phone numbers, and prefilled
  `mailto:` links, so contacting a parent doesn't mean copying digits by hand

### Public surface

- **Tutor library** — a login-free page listing every opted-in tutor, filterable by subject and
  city, with a per-tutor profile page and a rate-limited contact form
- **Profile sharing** — a share dialog with a copyable link, a WhatsApp share, and a QR code
  (generated lazily, only when the dialog opens)
- **Site feedback** — a permanent "beta" badge opening a short idea/bug form, open to anonymous
  visitors, rate-limited, stored in the database and emailed to the admin

### AI and extras

- **AI lesson planner** *(optional)* — builds a lesson plan from subject, topic, duration, grade
  level and free-text notes. The call is made server-side so the API key never reaches the
  browser. Gemini or Anthropic, chosen by whichever key is configured; the whole feature hides
  itself when neither is. For Gemini the model name isn't hardcoded — the app asks the provider
  which models the key may actually use and picks one, because Gemini model names churn and
  free-tier access differs per key
- **Practice games** — three self-contained games in the student portal (quick arithmetic,
  English vocabulary matching, reading comprehension). The content is checked-in data, not
  model-generated: instant, free, offline-capable, and reviewed in advance
- **Light and dark mode** — follows the operating system by default, with a toggle in every
  shell; the choice is remembered and applied before first paint, so there is no white flash

## Screens

Every screenshot below is the running app against seeded data — no mockups. The UI is Hebrew and
right-to-left throughout.

### The tutor's app

|  |  |
|---|---|
| [![Dashboard](docs/images/dashboard.png)](docs/images/dashboard.png) | [![Student card](docs/images/student-detail.png)](docs/images/student-detail.png) |
| **Home** — today's lessons, pending requests, open charges, and lessons still waiting to be closed. | **Student card** — details, linked parents with one-tap WhatsApp and email, and pedagogical notes carrying their visibility ("hidden from student" / "visible to parent"). |
| [![Payments](docs/images/payments.png)](docs/images/payments.png) | [![Reports](docs/images/reports.png)](docs/images/reports.png) |
| **Payments** — open charges grouped by parent, and the history of what has been settled. | **Reports** — monthly income and attendance, per student, exportable to CSV. |

[![Lesson calendar](docs/images/calendar.png)](docs/images/calendar.png)

**Calendar** — completed lessons, scheduled ones, a recurring weekly series, an all-day personal
event, and the tutor's own availability windows above the grid. The banner counts lessons that
have already happened and are still waiting to be closed.

[![Messages](docs/images/messages.png)](docs/images/messages.png)

**Messages** — one inbox for every conversation with students and parents, unread state tracked
on both sides.

### The portals

|  |  |
|---|---|
| [![Parent portal](docs/images/parent-portal.png)](docs/images/parent-portal.png) | [![Student portal](docs/images/student-portal.png)](docs/images/student-portal.png) |
| **Parent** — their children's upcoming lessons, what is open to pay, notes and materials shared with them. | **Student** — their own schedule, the notes marked visible to them, materials, and practice games. No payment information at all. |

### Public, and without a login

|  |  |
|---|---|
| [![Tutor profile](docs/images/teacher-profile.png)](docs/images/teacher-profile.png) | [![The library on a phone](docs/images/library-mobile.png)](docs/images/library-mobile.png) |
| **Tutor profile** — subjects, price, cancellation policy and a contact form, for tutors who opted into the library. | **On a phone** — the same library, responsive down to a narrow screen. |

### Light and dark

The theme follows the operating system, with a toggle in every shell; the stored choice is applied
before Angular boots, so the page never flashes light before turning dark.

|  |  |
|---|---|
| [![Dashboard, dark](docs/images/dashboard-dark.png)](docs/images/dashboard-dark.png) | [![Calendar, dark](docs/images/calendar-dark.png)](docs/images/calendar-dark.png) |

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | ASP.NET Core Web API (.NET 10, C#) |
| ORM | Entity Framework Core + Npgsql |
| Auth | ASP.NET Core Identity + JWT access tokens + rotating refresh tokens |
| Background jobs | Hangfire (PostgreSQL storage) — lesson reminders, payment reminders, series generation |
| Email | Brevo or SendGrid Web API in production; MailKit/SMTP → Mailpit locally |
| LLM *(optional)* | Gemini or Anthropic, server-side only |
| Frontend | Angular 21 + PrimeNG (custom preset over Aura, light/dark), FullCalendar, RTL Hebrew UI |
| Database | PostgreSQL |
| Local dev infra | Docker Compose — PostgreSQL + Mailpit (SMTP sandbox with a web inbox) |

The product is Hebrew and Israel-only by design: one timezone (`Asia/Jerusalem`, with UTC stored
in the database and local wall-clock time preserved across DST for recurring lessons), one
calendar, Israeli phone formats, and PrimeNG localized to Hebrew.

The frontend stays on Angular 21 and PrimeNG 21 for now. PrimeNG 21 is MIT-licensed. PrimeNG 22
moved to the PrimeUI License, which needs a license key: a free Community License for small
teams that meet its conditions (renewed every year), or a paid commercial one. Without a valid
key it may show a license notice in the app. PrimeNG 21 requires Angular 21, so Angular 22
means PrimeNG 22 as well. Angular 21 receives long-term support until about May 2027. Before
then, the choice is between a PrimeNG key and another component library.

## Design System

The UI is not stock Aura. `frontend/src/app/core/theme/talmidon-preset.ts` defines the product's
whole visual language through PrimeNG's `definePreset`, and the rule in `styles.scss` is that no
component may hardcode a color:

- **Palette** — teal primary; warm `stone` surfaces in light mode (a "paper" feel that suits a
  learning product and sets off the cool teal), and a hand-tuned deep blue-charcoal ramp in dark
  mode rather than an automatic inversion.
- **Component tokens** — card, button, menubar, tag, dialog, datatable, toast, popover, menu and
  tooltip are tuned at the token level, so screens rarely need local CSS to override PrimeNG.
- **Custom tokens** — elevation, hero gradient, glass, and state tints are declared under the
  preset's `extend` block, which publishes them as `--p-talmidon-*` CSS variables that flip with
  the color scheme. This is what lets one stylesheet serve both themes.
- **Dark mode** — `ThemeService` toggles `.app-dark` on `<html>`, the same selector passed to
  `providePrimeNG`. A small inline script in `index.html` applies the stored choice before Angular
  boots, which is the only way to avoid a flash of light theme on load.
- **Shared primitives** — `shared/ui/` holds the pieces every screen reuses: `app-page-header`,
  `app-empty-state`, `app-stat-card`, `app-auth-layout`, the theme toggle, the user menu, the
  quick-search palette, the subject picker, the share-profile dialog and the beta-feedback badge —
  so every screen opens with the same hierarchy and every empty list says something useful
  instead of each screen inventing its own phrasing.
- **Motion** — staggered card entrances, scroll-reveal (`appReveal`), animated counters
  (`appCountUp`), a pointer-tracking spotlight (`appSpotlight`) and shimmer skeletons. Each is a
  small directive over `IntersectionObserver` / `requestAnimationFrame` rather than a dependency,
  and every one of them is inert under `prefers-reduced-motion`. Route changes use Angular's
  `withViewTransitions()`.
- **Public surface** — the login-free pages (library, tutor profile) and the four auth screens
  share one visual language: an animated aurora gradient over a dot grid, and, on auth, a
  branded split panel (`app-auth-layout`) that collapses to the form alone on small screens.

## Multi-Tenancy & Security

- **Tenant isolation, defense in depth:** an EF Core global query filter on every
  tenant-owned entity, `TenantId` enforcement inside `SaveChanges`, and composite
  `(Id, TenantId)` foreign keys at the database level — three independent layers, so a
  single missed filter can't leak data across tutors.
- **Auth:** short-lived JWT access tokens (15 min) + refresh tokens with rotation and
  **reuse detection** (a replayed refresh token revokes the entire token family).
- Mandatory email confirmation, account lockout after repeated failures, rate limiting,
  registration responses that don't leak whether an email already exists, and a
  fail-safe authorization default (`RequireAuthenticatedUser`) so a forgotten
  `[Authorize]` attribute fails closed, not open.
- **Deliberate exceptions, each explicit:** background jobs and the admin role have no tenant
  context, so they call `IgnoreQueryFilters()` on purpose and in named places; the anonymous
  contact form writes an explicit `TenantId`, which is exactly the case `EnforceTenantOnSave`
  permits.
- **Security headers on both sides.** The site (`frontend/vercel.json`, mirrored in
  `frontend/Caddyfile`) sends a Content-Security-Policy that allows scripts only from the
  site itself plus the one inline theme script, by hash, and allows only the API and
  Google Fonts as outside origins. It also blocks framing and turns off sniffing.
  The API sends a closed policy (`default-src 'none'`) on every response, because none of
  its responses — JSON, CSV, uploaded profile photos — is a page that should run.
  `security-headers.spec.ts` fails when the two config files drift apart, when the inline
  script changes without its hash, or when the API URL leaves the policy. The production build
  does not inline critical CSS: Angular loads the stylesheet through an `onload` handler then,
  which the policy blocks, and the site would come up unstyled.
- **Client-side validation mirrors every server-side rule** (`DataAnnotations` on the API
  DTOs ↔ Angular `Validators` in `core/forms/`) — the same password policy, max lengths,
  and cross-field checks (e.g. end time after start time) are enforced on both sides.
- **Known advisories block the build.** CI runs `npm audit --omit=dev` and fails on any
  advisory in the packages that ship to the browser. Dev tooling is not gated: some of its
  advisories are fixed only in Angular CLI 22, which waits on the move to Angular 22.

## Project Structure

```
Talmidon/
├── backend/
│   ├── Talmidon.Domain/          # Entities, enums, Jewish calendar, app timezone — no external deps
│   ├── Talmidon.Infrastructure/
│   │   ├── Data/                 # EF Core DbContext, migrations, tenant query filters
│   │   ├── Identity/             # ApplicationUser, roles
│   │   ├── Auth/                 # JWT + refresh token issuing and rotation
│   │   ├── Multitenancy/         # ICurrentTenant, tenant resolution and SaveChanges enforcement
│   │   ├── Email/                # IEmailSender: Brevo / SendGrid / SMTP, plus templates
│   │   ├── Scheduling/           # LessonSeriesGenerator — recurring-lesson expansion
│   │   ├── BackgroundJobs/       # Lesson reminders, payment reminders, series generation
│   │   └── Ai/                   # ILessonPlanner: Gemini / Anthropic + provider selection
│   ├── Talmidon.Api/             # Controllers, request/response contracts, Program.cs wiring
│   └── Talmidon.Tests/           # xUnit v3 integration tests — tenant isolation, auth, IDOR, domain rules
├── frontend/
│   └── src/app/
│       ├── core/                 # Auth + guards, HTTP interceptors, forms, models, i18n, theme preset
│       ├── shared/               # UI primitives, calendar wrapper, avatars, CSV export, WhatsApp/mailto
│       └── features/
│           ├── auth/             # Login, registration, forgot/set password
│           ├── public/           # Login-free tutor library + public profile
│           ├── teacher/          # Teacher shell, profile, first-run setup, account settings
│           ├── dashboard/        # Teacher home
│           ├── students/         # Student list, student detail, parent linking
│           ├── parents/          # Parent models + service
│           ├── notes/            # Pedagogical notes
│           ├── lessons/          # Lesson calendar, series, requests, change requests
│           ├── payments/         # Open charges, payment history
│           ├── reports/          # Income and attendance reports + CSV export
│           ├── resources/        # Study materials — service + shared list, used by all three roles
│           ├── messages/         # Threaded messaging (teacher inbox + portal view)
│           ├── notifications/    # Notification center and bell
│           ├── contact-requests/ # Enquiries from the public library + the public contact form
│           ├── ai/               # Lesson planner screen
│           ├── admin/            # Platform admin: tutors, subject suggestions, site feedback
│           ├── parent-portal/    # Parent-facing schedule / notes / payments / materials / messages
│           └── student-portal/   # Student-facing schedule / notes / materials / messages / games
└── docs/                          # Requirements, database schema, screen designs (Hebrew)
```

## Getting Started

### Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js](https://nodejs.org/) 26 and npm: the version in `.nvmrc` (`nvm use` picks it up), which CI and
  the production image use too. Other versions build the app, but count unit test coverage differently.
- [Docker](https://www.docker.com/) (for PostgreSQL and the local mail sandbox)

### 1. Start local infrastructure

```bash
docker compose up -d
```

Brings up PostgreSQL on `5432` and [Mailpit](https://github.com/axllent/mailpit) — a local
SMTP server with a web inbox at **http://localhost:8025**, so you can read confirmation and
invitation emails without a real mail provider.

### 2. Configure the API

```bash
cp backend/Talmidon.Api/appsettings.Development.example.json \
   backend/Talmidon.Api/appsettings.Development.json
```

Fill in `Jwt:SecretKey` with 32+ random bytes (`openssl rand -base64 48`). The real
`appsettings.Development.json` is gitignored.

### 3. Run the backend

```bash
# Apply database migrations (first run, or after a schema change):
dotnet ef database update --project backend/Talmidon.Infrastructure --startup-project backend/Talmidon.Api

# Start the API:
dotnet run --project backend/Talmidon.Api
```

The API listens on **http://localhost:5208**. In development only, the Hangfire dashboard is
exposed at **http://localhost:5208/hangfire** — it authenticates via cookie rather than the JWT,
so it is never mapped outside development.

### 4. Run the frontend

```bash
cd frontend
npm install
npm start
```

The app is served at **http://localhost:4200**.

### 5. Sign up

Open http://localhost:4200, register as a teacher, and confirm the account via the link
in the confirmation email — check Mailpit at http://localhost:8025 instead of a real
inbox.

## Testing

```bash
docker compose up -d   # the tests need a real Postgres, same as local dev
dotnet test backend/Talmidon.Tests
```

The suite runs the real API in-process (`WebApplicationFactory`) against its own `talmidon_test`
database on the same PostgreSQL server — not mocks, not an in-memory provider — so the actual
EF Core global query filters and Npgsql behavior are what's under test. Every run drops and
recreates that database and builds its schema from the migrations, so a local run starts from
the same empty state as CI, whichever branch last ran there. Only `talmidon_test` is touched;
the development database is left alone. CI (`.github/workflows/ci.yml`) runs the same
suite against a Postgres service container, plus a production build of the frontend, its unit
tests, and the browser tests below.

To see what the suite covers:

```bash
dotnet tool restore
dotnet test backend/Talmidon.Tests --settings backend/coverage.runsettings --results-directory backend/coverage-results
dotnet reportgenerator -reports:"backend/coverage-results/*/coverage.cobertura.xml" -targetdir:backend/coverage-report
```

The report is in `backend/coverage-report/index.html`; EF Core migrations are left out of the
count. CI runs the suite this way: the totals for each project appear in the job summary, the
report is attached to the run, and the job fails below the floor set in the workflow
(`MIN_LINES` and `MIN_BRANCHES`, about a point under today's 96% of lines and 86% of branches).
Raise it when coverage goes up. The test host does not start the Hangfire server, so no
scheduled job runs in the middle of the suite and the same code gives the same numbers on every
run; the jobs are tested by calling them directly.

Coverage is aimed at the highest-blast-radius failure modes for a multi-tenant app, plus the
core domain rules that are easy to silently break in a refactor:

- **Isolation & authorization:** one tutor can never read, list, or modify another tutor's data
  (`TenantIsolationTests`); a parent or student can't reach a teacher-only endpoint
  (`RoleAuthorizationTests`); a parent can't act on a lesson belonging to a different parent's
  child under the same tutor (`ParentIdorTests`); two students under the same tutor never see
  each other's lessons or notes, and a student can't reach a teacher-only by-id endpoint at all,
  even for their own record (`StudentIdorTests`).
- **Auth lifecycle & tokens:** register → confirm → login → forgot-password → change-password
  end to end (`AuthFlowTests`); refresh-token rotation, and reuse of an already-rotated token
  revoking the entire token family (`RefreshTokenReuseTests`).
- **Lesson state machine:** every status-transition guard — updating/deleting/completing a
  lesson in the wrong state, approving/declining a request twice, a duplicate pending
  change-request — plus the actual effect of an approved cancel/reschedule on the lesson
  (`LessonStatusTransitionTests`); and a student's own lesson request arriving as `Requested`
  and waiting for approval rather than booking itself (`StudentLessonRequestTests`).
- **Recurring lessons:** creating a series produces exactly the occurrences its end condition
  implies, each an independent lesson; re-running the generator over the same horizon adds
  nothing (the bookmark holds); cancelling a series never touches lessons already completed and
  honours the "delete future occurrences" flag either way; and an occurrence keeps its local
  time of day across a DST change rather than drifting an hour (`LessonSeriesTests`). The
  Hebrew-calendar rules themselves, leap years and Adar II included, are tested separately
  (`JewishCalendarTests`), as is the DST-safe local↔UTC conversion they depend on
  (`AppTimeZoneTests`).
- **Note visibility:** the server-enforced rule that a note visible to the student is always
  visible to the parent too, on both create and update, and that each portal's endpoint only
  ever returns notes actually marked visible to it (`NoteVisibilityTests`).
- **Payments/billing:** the guards on marking lessons paid (already paid, not billable, or
  belonging to a different parent's child) and the full mark-paid → appears on the payment →
  disappears from open charges → delete reopens it cycle (`PaymentsTests`); the attendance
  report's counting and missed-percentage math (`AttendanceReportTests`).
- **Messaging:** a message reaches its thread and nobody else's, and unread state is correct in
  both directions — the badge that tells a tutor something is waiting depends on it
  (`MessagingTests`).
- **Calendar events:** full CRUD for the tutor, isolation between tutors, no exposure to a
  parent or student, rejection of an end before its start, and a multi-day event that began
  before the requested window still showing inside it — otherwise a week's holiday would vanish
  from the calendar on its second day (`CalendarEventTests`).
- **Admin & feedback:** the cross-tenant tutor list, lock/unlock through Identity's lockout, and
  the role being unreachable for teachers and anonymous callers (`AdminTests`); site feedback being open
  to anonymous senders and readable by the admin alone — the two properties that *are* the
  feature (`SiteFeedbackTests`).
- **Study materials:** a material reaches the student it was written for and that student's
  parents, and nobody else — not a second student of the same tutor, not a second parent under
  that tutor, and not another tutor at all (`StudentResourcesTests`). Creation is restricted to
  `http`/`https`, since the link is rendered as a clickable anchor inside someone else's portal.
- **AI provider selection:** which planner gets registered for a given combination of keys and
  explicit configuration — free tier before paid, so a paid key left configured "to try it"
  can't start billing quietly (`LessonPlannerSelectionTests`); Gemini model picking and request
  shaping (`GeminiModelChoiceTests`, `GeminiRequestTests`); and the Gemini planner against a fake
  server for everything the provider can answer — a model that no longer exists replaced by the
  best one the key can use, busy retries and a switch to another model, an exhausted quota not
  retried, a blocked or cut-off answer, a dropped connection, and the key never passed on in the
  error details (`GeminiLessonPlannerTests`). These are pure unit tests — no network, no key
  needed.
- **Email delivery:** what actually goes over the wire — the Brevo request with its key header,
  and an SMTP session against a small in-process server, signing in only when a user is set; a
  refused or unreachable send throws, so the caller logs it (`EmailSenderTests`). Every ASP.NET
  Identity error has a Hebrew version, so a new Identity release cannot leak an English message
  into the sign-up forms (`HebrewIdentityErrorDescriberTests`).
- **Background jobs:** lesson reminders go out once, as one email per parent, for scheduled
  lessons in the next 24 hours only; a failed send is logged without stopping the others, and
  tried again on the next hourly run; series
  generation fills in the coming occurrences and closes a finished series; the monthly payment
  reminder reaches every parent with open charges, while a tutor's own button reaches only hers;
  error log cleanup keeps the last 30 days; and every job stays registered on its schedule
  (`BackgroundJobTests`).
- **Rate limiting:** the per-IP limit on `/api/auth/*` actually returns 429 once exceeded
  (`RateLimitingTests`) — this needs its own `WebApplicationFactory` with a small permit limit,
  since the shared test fixture intentionally inflates the limit for every other test.

### Frontend

```bash
cd frontend
npm test -- --watch=false
```

Vitest specs next to the code they cover. They cover the session and the token-refresh
interceptor, the route guards, the sign-in screens, the public library and contact form, the
dashboard, and `security-headers.spec.ts`, which keeps the CSP in `vercel.json` in step with the
code.

```bash
npm run test:coverage
```

runs the same specs and measures how much of `src/app` they cover, with a report in
`coverage/talmidon/index.html`. CI runs it this way: the totals appear in the job summary, the
report is attached to the run, and the job fails if coverage falls below the floor in
`angular.json` (`coverageThresholds`). The floor sits just under today's coverage as CI measures
it (about 93% of lines); raise it when new tests push coverage up, so it cannot slide back. Set it
from the CI numbers: the Node version changes what V8 counts, and Node 22 reports about three
points more than the Node 26 that CI runs.

```bash
npm run format
```

formats the frontend with Prettier (`.prettierrc`: 100 columns, single quotes, the Angular
parser for templates). CI runs `npm run format:check` and fails on any file that is not
formatted, so run `npm run format` before pushing, or let the editor format on save.

```bash
npm run lint
```

runs ESLint over the code, the templates and the Playwright tests (`eslint.config.js`: the
recommended rules of ESLint, typescript-eslint and angular-eslint, with its template
accessibility checks). CI fails on any error.

### In a real browser

```bash
docker compose up -d db
cd frontend
npx playwright install chromium   # once
npm run e2e
```

`npm run e2e` builds the site for production, pointed at a local API, and runs the Playwright tests
in `frontend/e2e/`. Playwright starts the API itself, against its own `talmidon_e2e` database,
and serves the build with the headers from `vercel.json`. The tests run under the real CSP, and
any blocked script or uncaught error fails them. `teacher-journey.e2e.ts` follows a new teacher
through these steps:

1. registration and login;
2. profile setup;
3. a parent and a student;
4. a lesson, marked as taught;
5. collecting its payment;
6. a parent finding her in the public library and sending an enquiry, which reaches her inbox.

`portals.e2e.ts` signs in as a parent and as a student, against a teacher set up through the API
(`seed.ts`) with lessons, notes, a charge and a study material, and checks that each sees what is
meant for them:

- the parent sees the notes marked for parents, and the one marked for the student, but not a
  private one; the student sees only the note shared with her;
- the parent sees the open charge, and the student has no payments in her menu or behind the
  parents' URL;
- both see the study material, and a message each sends reaches the teacher;
- each is sent back to their own portal from another role's pages.

`admin.e2e.ts` signs in as the admin, whom the API creates at startup from `Admin:Email` and
`Admin:Password` (the test values are in `accounts.ts`). The admin locks a teacher's account, the
teacher then cannot sign in, and after the admin unlocks it she can again.

`accessibility.e2e.ts` runs [axe-core](https://github.com/dequelabs/axe-core) on 27 screens, in
light mode and again in dark mode: the public pages, the teacher's profile setup and main screens,
both portals, and the admin screens, with the same seeded data. Any WCAG 2.1 A or AA violation fails it with the rule
and the element, so contrast, field labels and button names do not regress quietly with a design
change, including in the dark palette nobody sees while working in light mode. One rule is off on the
calendar pages only: FullCalendar scrolls its hours inside a `role="table"`, and giving that
scroller a tab stop, as the rule asks when the week has no focusable lesson, breaks the table's
ARIA structure instead.

`mobile.e2e.ts` opens the same screens on a 360-pixel phone and checks the phone rules from
`DESIGN.md`: no page scrolls sideways, every top bar stays on one row, and the add-student and
add-lesson dialogs fit on the screen. The screens both files go through are listed once, in
`screens.ts`.

Email confirmation is done straight in the database, since the tests run without a mail server.
For the same reason the parent and the student get the teacher's password hash there, in place of
the password they would set from the invitation link, which the backend tests cover.

CI runs both suites, the backend tests and the browser tests, on every pull request. It also
builds the two production images from `docker-compose.prod.yml`, so a change to a Dockerfile or
a new base image is caught before a deploy.

## Configuration

Local development reads connection details from `backend/Talmidon.Api/appsettings.Development.json`
(see `appsettings.Development.example.json` for the expected shape). For any non-local
deployment, supply these via environment variables instead of committing secrets:

| Variable | Purpose |
|---|---|
| `ConnectionStrings__Default` | PostgreSQL connection string (also used for Hangfire's job storage) |
| `Jwt__SecretKey` | JWT signing key — **32+ bytes**, high-entropy |
| `App__ApiBaseUrl` | Public base URL of the API (used in generated email links) |
| `App__ClientUrl` | Public base URL of the Angular app (CORS + email links) |
| `Email__FromAddress`, `Email__FromName` | Sender identity on outgoing email — `FromAddress` must be on a domain verified with your email provider |
| `Brevo__ApiKey` | [Brevo](https://www.brevo.com) API key. Takes precedence when set |
| `SendGrid__ApiKey` | [SendGrid](https://sendgrid.com) API key, used when `Brevo__ApiKey` is empty |
| `Email__*` (Host/Port/UseSsl/Username/Password) | Only used as a fallback when neither API key is set — SMTP host, port, and credentials |
| `Admin__Email`, `Admin__Password` | Optional. When both are set, a single platform-admin account is seeded on startup |
| `Ai__Gemini__ApiKey` / `GEMINI_API_KEY` | Optional. Enables the AI lesson planner via Gemini |
| `Anthropic__ApiKey` / `ANTHROPIC_API_KEY` | Optional. Enables the AI lesson planner via Anthropic |
| `Ai__Provider` / `AI_PROVIDER` | Optional. `gemini`, `anthropic`, or `none` — an explicit choice overrides key-based detection |

### Production email (Brevo or SendGrid)

By default the app sends every email — confirmation, password reset, parent/student
invitations, lesson and payment reminders, and receipts — over SMTP to Mailpit, which only works
locally. To send real email in production, configure one provider:

1. Create a [Brevo](https://www.brevo.com) or [SendGrid](https://sendgrid.com) account and verify
   a sender: either a single sender address or, better, an entire domain. Email sent from an
   unverified `Email__FromAddress` will be rejected.
2. Create an API key with send permission.
3. Set `Brevo__ApiKey` **or** `SendGrid__ApiKey` to that key, and `Email__FromAddress` to the
   verified sender, in your production environment's variables — never commit the key to a
   config file.

`AddInfrastructure` (`backend/Talmidon.Infrastructure/DependencyInjection.cs`) registers
`BrevoEmailSender` when `Brevo__ApiKey` is set, otherwise `SendGridEmailSender` when
`SendGrid__ApiKey` is set, otherwise the Mailpit-facing `SmtpEmailSender`. Every call site uses
the same `IEmailSender` interface, so no other code changes when you switch providers.

### AI lesson planner (optional)

Set `Ai__Gemini__ApiKey` (Google AI Studio) or `Anthropic__ApiKey` and the "lesson plan" screen
appears for teachers; leave both empty and the frontend hides the feature entirely after a single
availability check. With both set, Gemini wins unless `Ai__Provider` says otherwise — the free
tier is the safer default for a key that might have been left configured by accident. The key is
only ever read server-side, so it never reaches the browser and a teacher's quota can't be burned
from a devtools console.

## Deploying to production (single VPS + Docker)

`docker-compose.prod.yml` runs the whole stack on one server: Postgres, the API, and Caddy
(serving the built Angular app and reverse-proxying `/api/*` to the API, with fully automatic
HTTPS via Let's Encrypt — no certbot, no manual certificates). This is a one-domain deployment;
tenants (teachers) are separated by a JWT claim, not by subdomain, so no per-tenant DNS is needed.

### 1. Buy a domain and point it at the server

Register a domain with any registrar (Cloudflare Registrar and Namecheap are both simple).
Once you have a server (next step) and its public IP, create an **A record** at your domain's
DNS pointing your chosen hostname (e.g. `app.example.co.il`) at that IP. DNS propagation can take
anywhere from a few minutes to a few hours.

### 2. Provision the server

Any VPS with Docker works. A cheap option: [Hetzner Cloud](https://www.hetzner.com/cloud) or
[DigitalOcean](https://www.digitalocean.com), Ubuntu 24.04 LTS, 2 GB RAM minimum (4 GB is more
comfortable). Then, over SSH:

```bash
# Install Docker + the Compose plugin (Ubuntu/Debian)
curl -fsSL https://get.docker.com | sh

# Open HTTP/HTTPS to the outside world (Caddy needs both — it issues certificates over 80/443)
ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 22/tcp && ufw enable
```

### 3. Deploy the app

```bash
git clone <this repo's URL> talmidon && cd talmidon
cp .env.example .env
nano .env   # fill in DOMAIN, CLIENT_URL, API_BASE_URL, POSTGRES_PASSWORD, JWT_SECRET_KEY,
            # SENDGRID_API_KEY, EMAIL_FROM_ADDRESS (see the Configuration/email sections above)

docker compose -f docker-compose.prod.yml up -d --build
```

The API applies pending EF Core migrations automatically on startup (`MigrateDatabaseAsync` in
`Program.cs`), so there's no separate migration step. First boot: Caddy requests a certificate
for `DOMAIN` (needs the DNS record from step 1 to already resolve), Postgres initializes, and the
API seeds roles and — if `ADMIN_EMAIL`/`ADMIN_PASSWORD` are set — the one platform-admin account.
The recurring background jobs (hourly lesson reminders, daily series generation, monthly payment
reminders) register themselves with Hangfire on startup.

Check it came up clean:

```bash
docker compose -f docker-compose.prod.yml ps       # all three services healthy/running
docker compose -f docker-compose.prod.yml logs -f api   # watch for startup errors
```

Then visit `https://<DOMAIN>` in a browser.

### 4. Redeploying after changes

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

This rebuilds only the images whose source changed and restarts those containers; Postgres data
persists in the `talmidon_pgdata` named volume regardless.

## Running it on free plans

The hosted deployment (Vercel + Render + Neon) runs entirely on free plans. Two of
their limits are worth knowing about, because both are handled in the repository
rather than by paying.

**The API falls asleep.** A free Render web service spins down after a few minutes
without traffic, and the next request waits for it to boot. The person who pays that
cost is the worst possible one — a prospective student opening the public library or
the enquiry form, with no reason to believe the site is alive.

Two things address it:

- [`.github/workflows/keep-awake.yml`](.github/workflows/keep-awake.yml) pings
  `/api/health` every ten minutes, but only between 04:00 and 21:00 UTC (roughly
  waking hours in Israel). Not around the clock on purpose: free plans cap monthly
  running hours, and exhausting that would take the site down altogether, which is
  far worse than one slow request at 4am. Set a repository *variable* named
  `API_HEALTH_URL` to point it somewhere else.
- `/api/health` touches no database. Neon's free plan suspends the database by
  itself and meters compute hours, so a ping that ran a query would keep that awake
  too and spend the allowance on nothing. `HealthEndpointTests` fails if a database
  dependency is ever added to that controller.
- The API image is compiled ahead of time (ReadyToRun), so a cold start does not spend
  its first seconds compiling the app. Measured with the free plan's limits (0.1 CPU,
  512 MB), the API's own boot went from about 16.5 seconds to about 10.5; Render's time
  to bring the instance up comes on top of that.
- GitHub runs scheduled workflows on a best-effort basis, and drops most of these runs:
  in December 2026 the job ran two to four times a day instead of every ten minutes.
- Whatever cold start is left is no longer a silent spinner: any request still unanswered after four seconds shows
  *"השרת מתעורר. זה יכול לקחת עד דקה."*

The same job is the outage alarm. It retries for seven minutes and fails the run if
the API never answers, because a failed scheduled run is what makes GitHub send an
email. A single blocked request never trips it: an alarm that cries wolf is worth
less than no alarm at all. This exists because the API was once down for fifteen
minutes and the only reason anyone noticed was that someone happened to have the
hosting dashboard open.

> For that email to arrive, GitHub notifications for Actions have to be on. The
> setting that gives the alert without the noise of every CI run is
> **Settings → Notifications → Actions → Only notify for failed workflows**.

**Free database plans keep very little history.**
[`.github/workflows/backup.yml`](.github/workflows/backup.yml) takes a weekly
`pg_dump`, encrypts it on the runner and keeps it as a workflow artifact for 90 days.

> **The encryption is not optional here.** This repository is public, and artifacts
> of a public repository can be downloaded by anyone. An unencrypted dump would
> publish every student's name, every parent's phone number and every password hash
> to the open internet.

It needs two repository secrets (Settings → Secrets and variables → Actions):

| Secret | Value |
| --- | --- |
| `BACKUP_DATABASE_URL` | Neon connection string — the **direct** endpoint, not the pooled one. `pg_dump` cannot run through a pooler. |
| `BACKUP_PASSPHRASE` | A long random passphrase. |

**Keep the passphrase somewhere else as well** — a password manager, not only in
GitHub. Secrets cannot be read back after they are saved, and a backup nobody can
decrypt is not a backup. To restore:

```bash
gpg --decrypt talmidon-YYYY-MM-DD.sql.gpg > talmidon.sql
psql "$DATABASE_URL" -f talmidon.sql
```

One more thing to know about both workflows: GitHub disables scheduled workflows in a
repository that has had no activity for 60 days, and re-enabling them is manual.

## Documentation

See [docs/](docs/) for the original requirements specification, database schema design,
and screen/wireframe planning (in Hebrew), plus [docs/images/](docs/images/) — the
screenshots used in the *Screens* section above.

[CHANGELOG.md](CHANGELOG.md) lists what changed in each version. A GitHub release is
published with that version's section as its notes, by pushing a tag such as `v0.2.0` or by
running the *Release* workflow from the Actions tab with the version
(`.github/workflows/release.yml`), so the section goes in first.

[docs/social-preview/](docs/social-preview/) holds the image shown when a link to the
repository is shared (Settings → General → Social preview) and the page it is rendered from.

## License

Proprietary — copyright © 2026 Yehudit Pollock, all rights reserved. See [LICENSE](LICENSE).

The code is public so that it can be read and reviewed; it is not offered for reuse. If you
want to use any part of it, ask first.

---

Created by **Yehudit Pollock**
