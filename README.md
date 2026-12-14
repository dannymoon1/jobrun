# JobRun

Job simulations from Nigerian companies. Students complete short, realistic projects, earn verifiable certificates, and apply for roles. Companies publish simulations and hire from the people who finish them.

"JobRun" is a working name. To rename, edit `src/config/brand.ts` and the colour tokens at the top of `src/app/globals.css`.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Drizzle ORM · Auth.js v5 (email magic link + Google) · Resend · S3-compatible storage · Paystack

## Done means

| Requirement | Where |
|---|---|
| 3 fictional companies and 6 simulations across all tiers | `db/seed-content.ts`: Ferrow Bank, Tolani Freight, Brightcast Media; 2 Free, 2 Plus, 2 Pro (plus one company awaiting verification and one simulation awaiting approval) |
| Test logins for each role and tier | Table below; one click each with the dev login |
| Automated tests for access control and payment webhooks | `tests/access.test.ts`, `tests/learning.test.ts`, `tests/files.test.ts`, `tests/payments.test.ts` (and 11 more suites, 140 tests), plus Playwright journeys in `e2e/` |
| README covers setup, environment variables and deployment | This file and [DEPLOYMENT.md](DEPLOYMENT.md) |

## Build status

| Phase | Scope | Status |
|---|---|---|
| 1 | Setup, auth, roles, schema, seed data | ✅ |
| 2 | Company simulation builder, admin approval | ✅ |
| 3 | Catalogue, player, progress, certificates | ✅ |
| 4 | Tiers, locking, Paystack (test mode) | ✅ |
| 5 | Hiring dashboard, applications | – |
| 6 | Portfolio, skills report, CV builder | ✅ |
| 7 | Polish, tests, deployment guide | ✅ |

## Local setup

Requirements: Node 22+, PostgreSQL 14+.

```bash
git clone https://github.com/dannymoon1/jobrun && cd jobrun
cp .env.example .env            # then edit DATABASE_URL and AUTH_SECRET
npm install
npm run db:migrate              # applies SQL migrations in db/migrations
npm run db:seed                 # WIPES the database and loads demo data
npm run dev                     # http://localhost:3000
```

Quick Postgres with Docker:

```bash
docker run -d --name jobrun-db -p 5432:5432 \
  -e POSTGRES_USER=jobrun -e POSTGRES_PASSWORD=jobrun -e POSTGRES_DB=jobrun postgres:16
docker exec jobrun-db createdb -U jobrun jobrun_test   # for the test suite
```

### Signing in locally

- **Dev login:** with `ENABLE_DEV_LOGIN="true"`, the sign-in page lists every seeded test account, and one click signs you in. Dev login is always disabled when `NODE_ENV=production`.
- **Magic link:** with no `RESEND_API_KEY`, the sign-in link is printed in the terminal that runs `npm run dev`.
- **Google:** shown only when `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set.

### Test accounts (from the seed)

| Email | Role | What it's for |
|---|---|---|
| `admin@test.jobrun.dev` | Admin | Verification, approvals, plans |
| `ferrow@test.jobrun.dev` | Company (verified) | Ferrow Bank |
| `tolani@test.jobrun.dev` | Company (verified) | Tolani Freight |
| `brightcast@test.jobrun.dev` | Company (verified) | Brightcast Media (has one simulation awaiting approval) |
| `owode@test.jobrun.dev` | Company (pending) | Owode Agritech, waiting for admin verification |
| `free@test.jobrun.dev` | Student, Free | Has one completed simulation and a certificate (`JR-DEMO-FREE1`) |
| `plus@test.jobrun.dev` | Student, Plus | Active monthly subscription |
| `pro@test.jobrun.dev` | Student, Pro | Active subscription, public portfolio |
| `pass@test.jobrun.dev` | Student, Plus pass | 30-day pass paid by bank transfer |
| `expired@test.jobrun.dev` | Student, expired Plus | One finished Plus simulation (stays open), one unfinished one (locks) |

All companies, people and content are fictional.

The seed has 3 verified companies and 6 published simulations: two Free, two Plus and two Pro, covering every task type. One Pro simulation was proposed as Plus and raised by the admin, so the override log has an entry. There is also one extra simulation waiting in the approval queue, and one company waiting for verification.

## Changing the database

1. Edit `src/db/schema.ts`.
2. `npm run db:generate -- --name short_description` writes a new SQL file to `db/migrations/`. Review it.
3. `npm run db:migrate` applies it. Commit the schema and the migration together.

`npm run db:studio` opens a browser view of the data.

## What works so far

**Phase 1:** sign-in (magic link, Google, dev login), onboarding with consent, role areas, plans in the database.

**Phase 2:** company builder and admin approval.
- **Company settings:** edit company details and upload a CAC certificate, which puts the company in the admin queue. Changing the name or CAC number of a verified company sends it back for review.
- **Simulation builder:** `/company/simulations` covers the overview, skills, hours, difficulty and proposed tier. Modules can be added, reordered and deleted. Each module has a briefing, an optional YouTube/Vimeo link, and resources (uploaded files or https links, with an optional "template" flag). Tasks can be a quiz (multi-answer questions, explanations, pass mark), a written answer, a file upload or a code/link submission; non-quiz tasks have a model answer and a rubric with skills. There's a preview, a readiness checklist, submit, and withdraw.
- **Editing rules:** companies can edit drafts and simulations sent back with changes requested. A simulation in review or live is read-only to the company.
- **Admin:** `/admin/companies` is the verification queue (verify, reject with a note, revoke). `/admin/simulations` is the review queue. Approving publishes the simulation; the admin picks the final tier, and changing the proposed tier needs a reason. Pro early access defaults to 14 days. The admin can also send a simulation back with a note, change the tier of a live simulation (reason required; enrolled students keep access), or archive and restore it. `/admin/audit` lists recent actions. Every tier decision is kept in the tier history.
- **Files:** everything is stored privately. Downloads go through `/api/files/...`, which checks access and then redirects to a 5-minute signed URL. Uploads are checked by their actual contents (not the file name), limited in size, and given random keys.
- **Email:** companies are emailed about verification and review decisions, and admins about new requests. Without Resend, the emails print to the console.

**Phase 3:** catalogue, player, progress and certificates.
- **Catalogue (`/simulations`):** search by skill, company or topic, and filter by plan and difficulty. Signed-in students see each simulation's status: completed, in progress, locked or early access.
- **Simulation page:** shows the overview and the list of modules, with the right next step: sign in, start, continue, upgrade (keeping saved progress), or review your work and open the certificate.
- **Player (`/app/sim/<slug>/<n>`):** module navigation with a progress bar, the briefing, and resources. Templates are locked on the Free plan. Videos only load when the student taps play, to save data.
- **Tasks:**
  - **Quizzes:** graded on the server. A question counts only if exactly the right options are chosen. Students can retry until they pass; explanations show after an attempt.
  - **Written answers and links:** drafts autosave as the student types. File uploads are checked by their contents.
  - **Model answers:** shown only after the student submits. Correct quiz answers are never sent to the browser before a submission exists.
- **Completion:** finishing the last module issues one certificate. The public page `/verify/<code>` shows only the name, simulation, company and date; it can be printed or saved as a PDF, and search engines don't index it. `/verify` lets anyone look up a code.
- **Company review (`/company/submissions`):** companies score each rubric criterion and leave feedback, which the student then sees. A reviewed answer can't be replaced. Students appear by name only if they opted in to recruiter visibility or applied to that company's role; otherwise the company sees a code that's different for each company.
- **Access rules:** all in one function, `decideAccess()` in `src/lib/access/simulation.ts`, checked on the server for every page, action and file download.
  - Completed simulations stay open.
  - When a plan lapses, only unfinished paid content locks; progress is kept.
  - Students already enrolled keep access if a simulation's tier goes up.
  - During early access, only Pro students can start a new simulation.
  - Archived simulations take no new students, but enrolled ones can finish.

**Phase 4:** plans and payments with Paystack.
- **`/app/billing`:**
  - A monthly subscription by card that renews automatically.
  - A one-off **30-day pass** paid by bank transfer, USSD or bank account. Passes stack if you buy another.
  - **Upgrade:** the new plan starts today for a fresh month, and the old plan is cancelled (no refund).
  - **Downgrade at the end of the period:** Paystack creates the lower subscription on the saved card, starting on the renewal date.
  - **Cancel** keeps access until the end of the paid period. **Keep my plan** undoes a cancel or a scheduled downgrade. **Update card** opens Paystack's page for managing the card.
  - Payment history, with a printable receipt for each payment.
- **When access is granted:** only from a signed webhook, or when the server checks the payment directly with Paystack on the return page. Never from the browser redirect alone.
- **Webhook (`/api/webhooks/paystack`):**
  - The signature is checked on the raw body. Both of Paystack's signature headers are accepted; the newer one is rejected if its timestamp is more than 5 minutes old.
  - An exact repeat of an event is recorded once. Every handler is also safe to run twice: a payment moves from pending to paid only once, and simultaneous deliveries for the same student are processed one at a time.
  - Amount and currency are checked against what was asked for.
  - If an event arrives before the payment record exists, it's handled in either order.
  - When a subscription is disabled, the student keeps the time already paid for.
  - A refund ends the pass.
  - If processing fails, the app returns an error, so Paystack retries.
- **Admin `/admin/plans`:**
  - Edit names, prices, pass prices, whether a plan is on sale, and the value and label of every feature.
  - "Create Paystack plan" creates the plan in Paystack.
  - Changing a price retires the old Paystack plan, but existing subscribers keep renewing on it at their price.
- **Admin `/admin/payments`:** payments, revenue for the last 30 days, and the webhook log.

**Phase 5:** hiring.
- **Roles (`/company/jobs`):** companies draft internships and jobs with location, remote or hybrid, pay and a closing date. A role can link to one of the company's live simulations, either recommended or required before applying. Only verified companies can publish. A role that has applicants can be closed but not deleted.
- **Public jobs board (`/jobs`):** search plus internship, job and remote filters. Only open roles from verified companies appear.
- **Applying:** students tick a box to share their profile, email, certificates and work on that company's simulations with the company. They can add an optional note, and can withdraw any time before an offer. Roles that require a simulation send the student to finish it first.
- **Pipeline:** each role's applicants can be filtered by status and moved through applied, shortlisted, interview, offered and rejected. Every change is recorded in the application's history and emailed to the student. Students follow their progress on `/app/jobs`.
- **Company dashboard:** enrolments, completion rate, work to review, shortlist size, applications at each stage, recent applications, and a table for each simulation (enrolled, completed, average quiz score, to review).
- **Candidates (`/company/candidates`):**
  - **Who appears:** only students who opted in to recruiter visibility.
  - **Search:** by skills, state, school, or "completed one of our simulations".
  - **Ranking:** `rankCandidates()` scores matching skills, completed simulations (the company's own count extra), and rubric and quiz scores. A student's plan is not an input; a test confirms that upgrading a student doesn't change their score or position.
  - **Shortlist** with private notes.
  - **Candidate page:** profile, certificates, applications to that company, and work and scores on that company's own simulations only. Email is shown only after the student applies; otherwise "Invite to apply" sends the student an email on the company's behalf.
- **Student profile (`/app/profile`):** headline, bio, school, course, graduation year, state, skills and links. The recruiter-visibility switch records consent when turned on and marks it withdrawn when turned off. Students who opt out disappear from search and from shortlists unless they've applied.

**Phase 6:** career tools. What each plan gets comes from the plan features in the database.
- **Portfolio (`/app/portfolio` → public `/p/<link>`):**
  - Private until the student publishes. It never shows their email.
  - **Free (basic):** profile, skills and verified certificates.
  - **Plus (full):** adds up to 12 work samples, picked from the student's own written, file or link submissions, or from outside https links. Sample files can be downloaded only while the portfolio is published.
  - **Pro (custom link):** adds a chosen link such as `/p/your-name`. Links are checked for format, reserved words and uniqueness.
  - **After a downgrade:** samples are hidden but kept, the custom link stops working, and the generated link always keeps working.
- **Skills report (`/app/skills`):**
  - Built only from assessed work: company rubric scores on criteria tagged with a skill, and the best score on each quiz. Quiz scores count half and are credited to the simulation's skills.
  - **Plus:** a score and level for each skill.
  - **Pro:** also shows the evidence behind each score and suggests next simulations for weaker or untested skills. Simulations already started are left out, and ones the student can start now come first.
- **CV builder (`/app/cv`):**
  - Starts from the student's profile and certificates, and includes verification links for their simulations.
  - **Plus:** the Classic template. **Pro:** Modern and Compact too.
  - Printing gives a clean A4 page, with text that can be selected and copied (better for CV-scanning software).
  - Students can attach a CV when applying; only that company can then open it.
  - **After a downgrade:** CVs are kept and can still be viewed and printed, but can't be edited, and Pro templates fall back to Classic.

## Setting up Paystack (test mode)

1. In the Paystack dashboard (test mode), go to Settings → API Keys & Webhooks. Copy the **test secret key** into `PAYSTACK_SECRET_KEY`.
2. Set the **test webhook URL** to `https://<your-host>/api/webhooks/paystack`. Paystack must be able to reach it: on a laptop, use a tunnel such as `cloudflared tunnel --url http://localhost:3000` or ngrok. Set `APP_URL` to the public URL too, so the return page works.
3. Create the plans with `npm run paystack:plans`, or with "Create Paystack plan" on `/admin/plans`.
4. Sign in as a Free student, go to **Plan**, and subscribe with Paystack's test card (from Paystack's test-payment docs), or buy a pass with the test bank transfer or USSD option.
5. Check `/admin/payments?view=webhooks`: each event should show ✓.

**Phase 7:** polish, tests and deployment.
- **NDPA rights (`/account/privacy`, for every role):**
  - Download all your data as JSON.
  - See your consent history.
  - Delete your account. This erases personal data and deletes certificates, so their verification links stop working, and cancels billing at Paystack. Payment records are kept for tax law, with the user link and raw payment data removed.
  - A company account's only member is asked to contact support, so the company isn't left with nobody on it.
- **Admin `/admin/users`:** search; suspend, with a reason recorded and the user signed out everywhere; restore; and delete on request. `npm run admin:create` creates the first production admin.
- **Reliability:** friendly error pages, loading skeletons for signed-in areas, and `/api/health` for uptime monitors.
- **Search and security:** `robots.txt` and `sitemap.xml`. Security headers include a Content Security Policy, plus HSTS in production.
- **Accessibility:** a skip link, landmarks, labelled progress bars, accent colour darkened to meet contrast guidelines, larger tap targets.
- **Lighthouse on mobile with simulated slow 4G:**

  | Page | Performance | Accessibility | Best practices | SEO |
  |---|---|---|---|---|
  | Home | 94 | 100 | 100 | 100 |
  | Simulations | 94 | 100 | 100 | 100 |
  | Jobs | 97 | 100 | 100 | 100 |
  | Pricing | 98 | 100 | 100 | 100 |

  Signed-in pages (dashboard, player, plan) score 94–96 for performance, and the player's one accessibility issue (an unlabelled progress bar) is fixed. Every page loads about 170–185 KB in total.
- **CI:** a GitHub Actions workflow runs lint, typecheck, unit tests, build and end-to-end tests on every push.

## Tests

```bash
npm test            # 140 unit/integration tests against a real Postgres
npm run test:e2e    # 9 browser journeys (Playwright, mobile viewport)
```

- **Unit/integration** tests use `TEST_DATABASE_URL`. The default is `postgresql://jobrun:jobrun@localhost:5432/jobrun_test`, and the database name must contain "test". Each run migrates and re-seeds it.
- **End-to-end** tests start a dev server on port 3210 against `E2E_DATABASE_URL` (default `…/jobrun_e2e`), which is migrated and seeded first. They cover:
  - public pages and sign-in redirects;
  - certificate verification;
  - a free student locked out of paid content, passing a quiz and keeping an autosaved draft;
  - an expired subscriber's locks;
  - a company building and submitting a simulation, and an admin approving it with a tier override;
  - applying, the pipeline, and opt-in candidate search;
  - data export and account deletion.

  First run: `createdb jobrun_e2e`, then `npx playwright install chromium`. Or point `PW_CHROME_PATH` at an installed Chrome.
- Other checks: `npm run typecheck`, `npm run lint`, `npm run build`.

## Environment variables

| Variable | Needed | Notes |
|---|---|---|
| `DATABASE_URL` | Always | Postgres connection string |
| `AUTH_SECRET` | Always | `npx auth secret` |
| `APP_URL` | Always | Public base URL, e.g. `https://jobrun.ng` |
| `ENABLE_DEV_LOGIN` | Dev only | `true` to show one-click test logins (ignored in production) |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Optional | Google OAuth. Redirect URI: `{APP_URL}/api/auth/callback/google` |
| `RESEND_API_KEY` / `EMAIL_FROM` | Production | Sending domain must be verified in Resend |
| `S3_ENDPOINT` / `S3_REGION` / `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Production | Any S3-compatible bucket (Cloudflare R2, AWS S3, Wasabi). Keep the bucket **private**. Without `S3_BUCKET`, files go to a local folder |
| `STORAGE_LOCAL_DIR` | Dev only | Local folder for uploads when S3 isn't set (default `.uploads`) |
| `PAYSTACK_SECRET_KEY` | For payments | `sk_test_…` until launch. Also signs legacy webhooks |
| `PAYSTACK_WEBHOOK_SECRET` | Optional | `whsec_…` signing secret, if your dashboard shows one (newer signature with replay protection) |
| `PAYSTACK_BASE_URL` | Tests only | Point at a mock Paystack |
| `UPLOAD_MAX_MB` | Vercel only | `4`. Vercel caps requests at 4.5 MB (the default is 10) |
| `DB_POOL_MAX` | Serverless only | `2` on Vercel (the default is 10) |
| `TEST_DATABASE_URL` / `E2E_DATABASE_URL` | Tests | Throwaway databases for the test suites |

## Project layout

```
src/db/schema.ts     database schema (Drizzle); the single source of truth
db/migrations/       generated SQL migrations (commit these)
db/migrate.ts        applies migrations (pure Node, no binaries)
db/seed.ts           demo data (+ seed-content.ts)
src/config/brand.ts  product name and copy
src/lib/auth/        Auth.js config, database adapter, role rules, session guards
src/lib/access/      tier calculation (and, from phase 4, all content locking)
src/server/          business logic used by server actions (testable without Next)
src/app/(public)     marketing, pricing, catalogue, legal
src/app/app          student area
src/app/company      company area
src/app/admin        admin area
src/proxy.ts         cheap "is there a session cookie" redirect (real checks are server-side)
tests/               Vitest suites (unit + Postgres-backed)
```

## Security notes

- Each area's layout checks the role, and every server action checks it again. `proxy.ts` is only a convenience redirect.
- Sessions are stored in the database, so suspending a user ends their sessions immediately.
- Sign-in is rate-limited per email and per IP, using a Postgres-backed limiter.
- Onboarding records consent to the terms and privacy notice, with a version number and timestamp. Recruiter visibility is off unless the student ticks the box.

## Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)**. It covers choosing a host (Render, Railway or Vercel), Postgres, Cloudflare R2, Resend, Google sign-in, every production variable, creating the first admin, switching Paystack from test to live, the pre-launch checklist (including NDPA items) and day-to-day operations.

In short: run `npm run db:migrate && npm run build` on each release, then `npm run admin:create -- you@yourdomain.ng` once. Never run `db:seed` in production.
