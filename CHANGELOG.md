# Changelog

Notable changes to Talmidon, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html); before 1.0, a minor version may
change behavior.

A GitHub release takes that version's section below as its notes, so add the section
first. Then either push a tag `vX.Y.Z`, or run the Release workflow from the Actions tab
with the version, which tags the latest commit on main.

## [Unreleased]

### Changed

- The API image is compiled ahead of time (ReadyToRun). On the free hosting plan's limits,
  the API boots in about 10.5 seconds instead of 16.5, so a visitor who wakes the server
  waits about 6 seconds less.

### Quality

- Tests for the "server is waking up" notice: it appears only after four seconds without an
  answer, and goes away when the request finishes, fails or is cancelled, also with several
  requests at once. Also tests for the conversation list in the messages screen.
- The Anthropic SDK used by the lesson planner is updated to 13.21.
- A reminder test no longer fails depending on the order the tests run in.

## [0.5.7] - 2026-12-19

### Quality

- CI fails when `npm audit` finds a known advisory in the site's production dependencies.
- Tests for the site's route map: each area lets in only its own role, every teacher screen
  goes through the profile-setup check, and all 35 lazily loaded screens load. Also tests for
  the student's notes screen. Frontend coverage is now 93% of lines.
- Patch updates to the frontend build tooling: Angular CLI 21.2.33, Playwright 1.66 and
  typescript-eslint 8.75.

## [0.5.6] - 2026-12-15

### Quality

- Tests for the rest of the Gemini lesson planner: a model list that cannot be read or has
  incomplete entries, a model already known to need thinking, a long error body, how model
  names are ranked, and the key read from the environment. Backend coverage is now 96% of
  lines and 86% of branches, and the CI floor was raised to match.

## [0.5.5] - 2026-12-14

### Fixed

- The message under a field that is too long read "מקסימון" instead of "מקסימום".

### Quality

- Tests for the message shown under an invalid field in every form: each kind of error,
  which one wins when there are several, the password policy one requirement at a time, and
  that nothing shows before the field is touched. Frontend coverage is now 91% of lines, and
  the CI floor was raised to match.

## [0.5.4] - 2026-12-14

### Quality

- Tests for the parent's learning resources and payments screens, and for the requests the
  parent portal sends.
- Tests for the admin area's frame (the open error count next to "Errors"), and for how a
  teacher's photo is cropped to a square, shrunk and uploaded, including a file the browser
  cannot read. Frontend coverage is now 90% of lines, and the CI floor was raised to match.

## [0.5.3] - 2026-12-14

### Quality

- The frontend is linted with ESLint (`npm run lint`), and CI fails on a lint error.
- Tests for the screens that had none or few: the parent, student and teacher shells, the
  student's home screen, the parent's notes and lessons, payments, the public contact form,
  the "beta" feedback form and the landing page counters. Frontend coverage is now 88% of
  lines and 88% of branches, and the CI floor was raised to match.

## [0.5.2] - 2026-12-13

### Fixed

- A learning resource's icon and label ("video", "cloud file") were chosen by whether the link's
  address contained a known site's name, so a link to `youtube.com.example.net` showed as a
  YouTube video and gave an unknown site the look of a familiar one. The site is now matched by
  its domain, or a subdomain of it.

### Quality

- The frontend is formatted with Prettier, and CI fails on a file that is not
  (`npm run format` fixes it; VS Code formats on save). `index.html` is left out: its inline
  script is allowed by its hash in the CSP, and reformatting it would block it.
- Tests for what a removed parent or student can still reach in messages, learning resources
  and payments (nothing), and for the payment and resource filters and checks. Backend coverage
  is now 96% of lines and 85% of branches.

## [0.5.1] - 2026-12-13

### Added

- The export screen lets a teacher choose a date range for lessons and payments, by picking
  the first and last day (both included), or with one click for this year or last year. The
  student list always downloads in full. A file for a range is named after it, such as
  `תלמידון - תשלומים - 2025-01-01 עד 2025-12-31.csv`.

### Fixed

- Exported files were saved as `talmidon-lessons.csv` instead of their dated Hebrew name,
  because the site runs on a different address from the API and the browser hid the file name
  from it. The API now lets the site read that header.

### Quality

- Tests for what a family can still do after the teacher removed them (nothing: every request
  is refused, though their sign-in has not yet expired), for the filters on the diary, notes,
  change requests and contact requests, for requests that cannot be met, for the lesson
  planner's endpoints (with the provider replaced by a fake), and for the teacher's contact
  request inbox. Backend coverage rises from 94% to 95.6% of lines and from 80% to 83% of
  branches, and the floor with it.

## [0.5.0] - 2026-12-11

### Changed

- The AI lesson planner, when it runs on Anthropic, now defaults to Claude Opus 5.5, which costs
  about a fifth less than Claude Opus 5 (`Ai__Anthropic__Model` still overrides it). A request
  the model declines by mistake is passed to a fallback model in the same call, instead of
  coming back to the teacher as declined.

### Fixed

- Exporting lessons for a date range (`/api/export/lessons.csv?from=...&to=...`) failed with a
  server error. The range is now applied, counted in Israeli days, so a lesson at half past
  midnight belongs to the day it starts in Israel. The export screen does not send a range, so
  only direct API calls were affected.

### Quality

- Tests for the Claude lesson planner, which had none: what is sent to the API, and how every
  answer it can give (a plan, a refusal, an empty answer, an error) reaches the teacher.
- Tests for the edge cases of lessons, messages, the data export, students and sign-in: times
  that make no sense, records that do not exist, actions a lesson's status no longer allows, a
  message about one child addressed to another child's parent, a login email that is already
  taken, broken links from the emails, and the lockout after five wrong passwords. Backend
  coverage rises from 92% to 94% of lines and from 74% to 80% of branches, and the floor with it.

## [0.4.2] - 2026-12-10

### Security

- Two advisories against packages the API runs with: GHSA-jhxf-6qff-p2jg (high) in
  Microsoft.Bcl.Cryptography, which the JWT libraries pull in, and GHSA-47j5-f64q-w7xc
  (moderate) in the ASP.NET Core Identity packages. Both are patched: the .NET 10 packages are
  at 10.0.16, and Microsoft.Bcl.Cryptography is referenced directly at a fixed version.

### Changed

- Dependency updates within the current majors: MailKit 5.1, the JWT libraries 8.25, the
  Anthropic SDK, Angular 21.2.27, Playwright and Prettier. Dependabot no longer proposes the
  .NET 11 majors of the ASP.NET Core, EF Core and Npgsql packages: the backend stays on
  .NET 10, the long-term support release, until moving on is a decision of its own.

### Quality

- Unit tests for the parts of the frontend that had none: how lessons, pending requests and
  personal events become calendar blocks, the calendar itself, the light and dark themes,
  focus returning to the button that opened a dialog, the lessons, messages, admin and
  teacher-profile services, the conversation window, the user menu, the admin feedback list,
  the data export and the change-password form. Frontend coverage rises from 76% to 82% of
  lines, and the floor with it.
- The backend tests move to xUnit v3, and every run starts on a freshly created test
  database, so a local run no longer carries data, or migrations from another branch, over
  from the runs before it.

## [0.4.1] - 2026-12-08

### Fixed

- The unread counters on the bell and the envelope in the top bar stopped refreshing after one
  failed request, such as a moment without a connection, until the page was reloaded. A failed
  check is now skipped, and the next one a minute later goes ahead.
- Admin error log: the copied details of a background job error had a double space in the
  "where" line, and an empty "where" line when the error had no path at all. The stack trace
  is now set off by a blank line, as intended; it used to run straight on from the summary.
- Students screen: a students or parents list that failed to load looked like an empty one
  ("no students yet", "no parents yet"), so a teacher could add someone again who was already
  there. It now says the list did not load. A failed parents list also no longer throws an
  unhandled error.
- Availability hours: when the saved hours failed to load, the editor showed an empty week, and
  saving replaces the whole schedule, so adding one window and saving would have wiped out all
  the others. Saving now waits until the hours have loaded, with a note and a "try again"
  button.
- Lists that failed to load no longer leave a form with nothing to choose and no word why: the
  students when scheduling a lesson, a parent's children when requesting a lesson or opening a
  new conversation, and the parents to link on a student's page now say they did not load.
  Requests the screen can do without (names in the top bar, filters, suggestions, the default
  lesson price) now fail quietly instead of as unhandled errors.

### Quality

- Unit tests for the student's lesson calendar and lesson requests, the teacher's contact
  requests inbox, the notifications bell and the messages envelope, the monthly reports and their
  CSV export, and the admin screens for teachers, subject suggestions and the error log. Frontend
  coverage rises from 63% to 71% of lines, and the floor with it.
- Unit tests for the rest of the students screen (giving up halfway through turning a contact
  request into a student, resending invitations, editing a parent, failures and the CSV export),
  the subject picker, the parent's home page and the list of learning resources. Frontend
  coverage rises to 76% of lines, and the floor with it.

## [0.4.0] - 2026-12-08

### Fixed

- A lesson reminder that failed to send is tried again on the next hourly run, until the lesson
  starts. Until now the lesson was marked as reminded anyway, so an hour of mail server trouble
  meant those parents never got their reminder. A lesson still counts as reminded once any of its
  parents got the email, so one parent's bad address does not resend it to the others every hour.
- A reply from a parent or a student moves the conversation to the top of their inbox, as a
  teacher's reply already did in hers. It used to stay in place until the page was reloaded,
  although the inbox is ordered by the latest message.

### Quality

- CI measures the backend tests' coverage too: a summary per project in the job, the full report
  attached to the run, and a floor just under today's 92% of lines and 74% of branches.
- Tests for the background jobs: lesson reminders, series generation, payment reminders and error
  log cleanup, each called directly. The test host no longer starts the Hangfire server, so a
  scheduled job can no longer run in the middle of the suite and change its results.
- Tests for the code that talks to outside services: the Gemini lesson planner against a fake
  server (missing models, busy retries, quota, blocked or cut-off answers, dropped connections),
  the Brevo and SMTP email senders, and the Hebrew versions of every Identity error message.
- Unit tests for the student portal games (the question engine over hundreds of random questions,
  scoring, streaks and personal bests), the student detail page, the parent and student inbox,
  the lesson plan screen, quick search and profile sharing. Frontend coverage rises from 48% to
  63% of lines, and the floor with it.

## [0.3.0] - 2026-12-08

### Changed

- Backend dependencies updated: ASP.NET Core and EF Core 10.0.15, Npgsql 10.0.4, MailKit 5,
  the Anthropic SDK 13.18, and the test tooling. Email sending moved to MailKit 5's new send
  API.

### Fixed

- Admin screens: the lock button and the red count of open errors in the menu were under the
  WCAG AA contrast ratio in light mode (3.8:1). Danger buttons and badges now use a darker red
  (4.8:1) everywhere.
- Admin menu: the errors item's accessible name now includes the count shown on it.

### Quality

- Browser tests for the admin: locking a teacher's account stops her from signing in, and
  unlocking it lets her back in. The admin screens are also checked for accessibility, in both
  modes, and at phone width.
- CI measures unit test coverage of the frontend, shows it in the job summary with the full
  report attached, and fails if it falls below a floor set just under today's level.
- CI starts the API's container image against a real database and waits for it to answer,
  so a base image the API cannot run on fails the build instead of the next deploy.
- Unit tests for the automatic sign-out and for the teacher's lesson calendar (answering requests,
  dragging lessons, changing a time, cancelling a series). Frontend coverage rose from 40% to 48%
  of lines, and the floor with it.
- Local development runs on the same Node version as CI and the production image, set once in
  `.nvmrc`.

## [0.2.0] - 2026-11-29

### Fixed

- Dark mode: the text of secondary, outlined and text buttons, toggle buttons and field
  placeholders was under the WCAG AA contrast ratio on cards (4.0:1). It now reaches 4.7:1.

### Quality

- The accessibility check in CI runs on every main screen in dark mode as well as light.
- A new phone-width check in CI: on a 360-pixel screen no page scrolls sideways, the top bar
  stays on one row, and dialogs fit on the screen.

## [0.1.0] - 2026-11-26

The first tagged version: the platform as it runs today. See the
[README](https://github.com/yt314/Talmidon#features) for the full feature list.

### Added

- **For tutors:** students and their parents, a lesson calendar with recurring weekly series
  that skip Jewish festivals, availability windows, pedagogical notes with per-note visibility,
  study materials, per-lesson billing with payment confirmations and monthly reminders,
  monthly income and attendance reports with CSV export, and one inbox for every conversation.
- **For parents and students:** portals scoped to exactly what concerns each of them. Parents
  see their children's lessons, shared notes, materials and payments, and can request or
  reschedule a lesson; students see their own schedule, notes and materials, and practice
  games, and never see payments.
- **For families looking for a tutor:** a public tutor library without a login, filtered by
  subject and city, with profile pages, a contact form and profile sharing by link, WhatsApp
  or QR code.
- An optional AI lesson planner (Gemini or Anthropic, whichever key is configured).
- Light and dark mode, Hebrew and right-to-left throughout.
- Production deployment with Docker Compose and Caddy, and weekly encrypted database backups.

### Quality

- CI runs the backend tests against PostgreSQL, the frontend unit tests, the production
  Docker images, and browser tests of the tutor's first day and of both portals.
- Every main screen of every role is checked for WCAG 2.1 AA accessibility in CI.
- Security headers and a content security policy on the site and the API; CodeQL and secret
  scanning on every pull request.
- The backend builds with warnings treated as errors, and dependency install scripts are
  denied.

[Unreleased]: https://github.com/yt314/Talmidon/compare/v0.5.7...HEAD
[0.5.7]: https://github.com/yt314/Talmidon/compare/v0.5.6...v0.5.7
[0.5.6]: https://github.com/yt314/Talmidon/compare/v0.5.5...v0.5.6
[0.5.5]: https://github.com/yt314/Talmidon/compare/v0.5.4...v0.5.5
[0.5.4]: https://github.com/yt314/Talmidon/compare/v0.5.3...v0.5.4
[0.5.3]: https://github.com/yt314/Talmidon/compare/v0.5.2...v0.5.3
[0.5.2]: https://github.com/yt314/Talmidon/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/yt314/Talmidon/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/yt314/Talmidon/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/yt314/Talmidon/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/yt314/Talmidon/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/yt314/Talmidon/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/yt314/Talmidon/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/yt314/Talmidon/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/yt314/Talmidon/releases/tag/v0.1.0
