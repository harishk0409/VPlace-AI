# VPlace AI

VPlace AI is a placement preparation workspace for university students. It connects technical practice, interview preparation, career fit and application tracking in one account, then uses the student's activity to recommend what to work on next.

## Competition demo

### Start the full application

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
docker compose up --build
```

Open [http://localhost:3000](http://localhost:3000), create a student account, and start from the dashboard. The app and PostgreSQL run as separate Compose services. The app waits for database health before it starts. Check the connection at [http://localhost:3000/api/health](http://localhost:3000/api/health).

The first database start loads `schema.sql`, then migrations `002` through `023` in order. PostgreSQL keeps data in the `pgdata` volume, so later starts do not reload seed data. The app safely reapplies migrations `010` through `023` at startup for existing databases. Migrations `012`, `013` and `015` expand practice content; `014` adds saved-practice and application follow-up storage; `016` stores AI mock-interview sessions and feedback; `017` stores each student's announcement read status; `018` adds per-student scheduled-email preferences; `019` stores agent plans and task status; `020` stores each student's private company and job-description readiness target; `021` stores admin-only student coaching notes and follow-ups; `022` stores password-reset tokens; `023` stores video-interview sessions and reports.

### Suggested 3-minute judge walkthrough

1. Create a student account and select a target role.
2. Show the dashboard readiness breakdown, current targets, recent activity and recommended next steps.
3. Solve a coding problem, answer aptitude questions, then show how activity updates the progress view.
4. Open the resume analyzer or paste a job description to show role-specific skill gaps.
5. Show the application tracker and explain how the student can track opportunities through an offer.
6. If an AI key is configured, generate a study plan or start a mock interview.

## Student features

### Personalized preparation dashboard

- Daily and weekly activity goals, week-over-week activity comparison, activity streaks, a 14-day chart and accuracy by topic.
- Topic mastery that weighs practice difficulty, accuracy, evidence and recency.
- A recent-activity feed showing the question/problem, category and recorded date.
- Five starter milestones for first coding solve, aptitude volume, interview reps, a five-day streak and cross-topic practice.
- A readiness estimate with a visible breakdown: coding is worth up to 50 points, aptitude up to 30, and interview practice up to 20.
- A downloadable student progress report with readiness components, topic accuracy, streaks, the last 14 days of activity and recent practice. It can be printed or saved as PDF from a browser.
- A next-action list based on weaker topics and due coding reviews.
- The readiness number is a practice-progress indicator. It is not a prediction or guarantee of a hiring outcome.

### Coding practice

- A searchable coding problem bank organized by algorithm pattern, with the LeetCode 75 core and an advanced extension.
- Search by problem title, LeetCode number or pattern, with a live result count.
- Per-account solved and revision tracking; problems open on LeetCode for code execution.
- Core and advanced problem sets, with saved practice shared across coding, aptitude and interview.
- Spaced reviews that reschedule at 1, 3, 7, 14 or 30 days based on whether the student remembers the solution.

### Aptitude preparation

- Practice mode chooses unseen questions before repeating previously answered questions.
- Choose from the syllabus course titles and filter practice or timed assessments by topic.
- Hints and explanations help students learn the method behind an answer.
- Timed assessments use up to 25 randomized questions and show the score, correct answers and explanations. Submission saves results in one database operation.

### Interview and AI coaching

- HR and technical question bank with tips, reference answers and practice tracking.
- Search question text and tips, filter by interview category, and see practiced-versus-total counts.
- Optional AI mock interviews with feedback and a model answer after each response; sessions, answers and scores are saved and can be reviewed later. Mock-interview answers count toward the placement-readiness interview component and the daily activity reports.
- An AI study plan and a floating coach that can use target role, aptitude accuracy and known skill gaps as context.
- The Placement Agent runs an observe-plan-act-learn cycle: it selects approved read-only tools to inspect skill gaps, missed questions, due coding reviews, applications or recent activity, then stores a goal-specific five-day action plan. Each plan shows what evidence it inspected, and students can revisit the latest 20 runs. Correct topic practice, completing a due coding review, resume analysis and a finished mock interview update matching tasks automatically; students may also mark an action done or skip it.

### Resume, role fit and applications

- Resume analysis supports PDF, DOCX and pasted text. It provides a skills match, missing keywords and improvement suggestions; AI feedback is optional.
- The resume builder includes skills, education, projects, experience, internships, certifications, achievements and leadership sections.
- Role-fit comparisons use resume skills and coding practice to surface gaps across supported roles.
- A readiness roadmap diagnoses evidence across profile setup, target-role skills, coding, aptitude, interviews, resume quality, application execution and a chosen company/job description. The student can save a private target company and job description, get prioritized next steps, and see why each area received its current status. It presents readiness as evidence and gaps, never as a guarantee of hiring.
- Job-description matching reports detected required skills, matched skills and missing skills.
- The application tracker follows opportunities through wishlist, applied, online test, interview, offer or rejected.
- Application deadlines, follow-up dates and a timestamped stage-change history keep next actions visible.

### Placement-cell administration

- Admin-only overview of student activity, aptitude performance, inactivity and department summaries.
- Student case management gives Placement Cell staff school/risk cohort filters, a private student evidence profile (practice topics, recent activity, resume/interview signals and application pipeline), and coaching notes with due dates, completion tracking and a central follow-up queue.
- Admin-only Placement Cell Agent that uses aggregate cohort signals to suggest 3–5 interventions and draft a targeted announcement. The admin reviews and edits the draft, chooses whether to post or email, and confirms delivery manually.
- Placement-cell announcements targeted to all students, at-risk students or a department; students see notices on their dashboard and can manage read status in their inbox. Admins can optionally email the same announcement when SMTP is configured.
- Student updates inbox with unread count, individually marked notices and a mark-all-read action; read state is saved between sessions.
- A review center combines most-recently missed aptitude questions, due spaced coding reviews, saved items and AI mock-interview feedback, with direct links back to practice.
- Application deadline and follow-up dates can be exported as an `.ics` calendar file.
- An admin can remove a student and associated records. The server prevents self-removal and deletion of another admin account.
- To promote an account to admin in a local demo database, sign up first, then run:

  ```sql
  UPDATE users SET role='admin' WHERE email=lower('admin@example.com');
  ```

  Replace the address with the account email. For the Compose database, run SQL with `docker compose exec db psql -U placement -d placement`.

## Automated student emails

When SMTP is configured, VPlace sends each non-admin student:

- **Morning reminder (default 7:00 AM):** today's daily target, weekly target and progress, yesterday's activity by topic, and a suggested study routine.
- **Evening report (default 9:00 PM):** daily and weekly target progress, coding/aptitude/interview activity, aptitude accuracy, topics practised, missed aptitude topics and a suggested next focus.

An admin can also send either report from Placement Cell to all students, at-risk students or a selected school. A manual send uses the configured SMTP mailbox and prevents a duplicate scheduled report of the same type for those recipients that day. Set `SMTP_USER` to the admin-controlled sending mailbox and `MAIL_FROM` to its approved display name and address.

Students can turn scheduled morning and evening reports on or off separately in Profile. Admin-triggered reports and targeted announcement emails are manual sends and remain under Placement Cell control. Times use `REPORT_TIMEZONE`, which defaults to `Asia/Kolkata`. Set `REPORT_MORNING_AT` and `REPORT_EVENING_AT` in `HH:mm` format to change them. The application process must remain online at the scheduled times. A unique database log prevents repeat sends after restarts; failed sends can be retried during the schedule window.

## Vercel demo deployment with Render Postgres

The Vercel Cron configuration sends the morning report at 07:00 and the evening report at 21:00 India time (01:30 and 15:30 UTC). Vercel Hobby runs scheduled jobs once per day with hour-level timing, so delivery may be delayed by up to about an hour. Vercel's `CRON_SECRET` protects both scheduled endpoints. The current in-process 30-second scheduler remains enabled for local/Docker deployments and is disabled automatically on Vercel.

Before the first deploy, initialize the newly created, empty Render database once from PowerShell at the repository root. Copy the Render database's **External Database URL** and ensure it includes `?sslmode=require`; Vercel cannot use Render's private internal URL.

```powershell
$env:DATABASE_URL = Read-Host "Paste the Render External Database URL"
node scripts/bootstrap-render-db.js
Remove-Item Env:DATABASE_URL
```

The initializer applies `schema.sql` and migrations `002` through `023` in one transaction, and refuses to run if `public.users` already exists. Do not run it against a database containing data.

In Vercel, import the GitHub repository and configure these environment variables for Production:

| Key | Value |
| --- | --- |
| `DATABASE_URL` | Render **External Database URL**, with `sslmode=require` |
| `JWT_SECRET` | A generated private value at least 32 characters long |
| `CRON_SECRET` | A generated private value; Vercel sends it to the scheduled routes as a bearer token |
| `GEMINI_API_KEY` | Optional; enables AI features |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Required for sending email; for Gmail, use `smtp.gmail.com`, your full Gmail address, and a Google App Password |
| `SMTP_PORT` | `465` for implicit TLS (default) or `587` for STARTTLS |
| `MAIL_FROM` | Optional sender label/address approved by your mail provider |
| `REPORT_TIMEZONE` | Optional; defaults to `Asia/Kolkata` |
| `REPORT_MORNING_AT`, `REPORT_EVENING_AT` | Optional; default to `07:00` and `21:00` |

Set up the database before creating the Vercel project. After environment variables are saved, deploy the Production branch and verify `/api/health`, account registration/login, AI status, and one admin-triggered test email. Vercel Hobby's once-daily cron limit and hour-level timing are suitable for a short demo, not exact-time delivery. Render's free PostgreSQL database expires after 30 days; back up or migrate any data you want to retain.

## Configuration

Copy `.env.example` to `.env` and set only the integrations you plan to use:

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs student login tokens. Use a private random value with at least 32 characters for production. |
| `CRON_SECRET` | Protects Vercel's scheduled email-report endpoints. |
| `GEMINI_API_KEY` | Enables AI study plans, explanations, mock interviews and coaching. |
| `GEMINI_MODEL` | Optional Gemini model override. |
| `SMTP_HOST` | SMTP server for automated student email. |
| `SMTP_PORT` | SMTP port; defaults to `465`. |
| `SMTP_USER`, `SMTP_PASS` | SMTP account credentials. Use a provider app password if required. |
| `MAIL_FROM` | Sender name and address for automatic reports, admin-triggered reports and announcements. |
| `REPORT_TIMEZONE` | Report schedule and date boundary; defaults to India time. |
| `REPORT_MORNING_AT`, `REPORT_EVENING_AT` | Daily reminder/report times in 24-hour `HH:mm` format. |

Email reports stay disabled until all required SMTP fields are present. Do not commit `.env`; it is ignored by Git and excluded from the Docker image.

## Local development

For a local Node.js process, start PostgreSQL with `docker compose up -d db`, install packages with `npm install`, and run `npm start`. `npm start` safely applies account, programme, practice content, password-reset and video-interview migrations before starting the server.

## Architecture

- **Browser UI:** single-page app in `public/index.html`, with adaptive-learning/admin screens in `public/engine-ui.js` and `public/admin-mode.js`.
- **API:** Express routes in `server.js` for accounts, learning activity, resumes and AI; adaptive learning and placement-cell routes live in `engine.js`.
- **Storage:** PostgreSQL stores accounts, question banks, attempts, goals, reviews, applications and scheduled-email logs.
- **AI:** Gemini is optional; core practice flows work without an AI key.
- **Email:** Nodemailer connects to the configured SMTP server. `email-reports.js` schedules timezone-aware daily delivery.

## Existing databases

Docker initialization scripts run only when the Postgres data directory is first created. Existing data is preserved when containers restart. Back up existing data before applying any older feature migration; the aptitude seed migration replaces the question bank when first applied. Migration `010` is idempotent and is applied by `npm start`.
