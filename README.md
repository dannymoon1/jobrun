# JobRun

Job simulations from Nigerian companies. Students complete short, realistic projects, earn verifiable certificates, and apply for roles. Companies publish simulations and hire from the people who finish them.

"JobRun" is a working name. To rename, edit `src/config/brand.ts` and the colour tokens at the top of `src/app/globals.css`.

## Stack

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Drizzle ORM · Auth.js v5 (email magic link + Google) · Resend · S3-compatible storage · Paystack

## Build status

| Phase | Scope | Status |
|---|---|---|
| 1 | Setup, auth, roles, schema, seed data | ✅ |
| 2 | Company simulation builder, admin approval | – |
| 3 | Catalogue, player, progress, certificates | – |
| 4 | Tiers, locking, Paystack (test mode) | – |
| 5 | Hiring dashboard, applications | – |
| 6 | Portfolio, skills report, CV builder | – |
| 7 | Polish, tests, deployment guide | – |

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

## Tests

```bash
npm test
```

The tests use a separate database. The default is `postgresql://jobrun:jobrun@localhost:5432/jobrun_test`; override it with `TEST_DATABASE_URL`. The suite refuses to run unless the database name contains "test". Each run applies migrations and re-seeds that database.

Other checks: `npm run typecheck`, `npm run lint`, `npm run build`.

## Environment variables

| Variable | Needed | Notes |
|---|---|---|
| `DATABASE_URL` | Always | Postgres connection string |
| `AUTH_SECRET` | Always | `npx auth secret` |
| `APP_URL` | Always | Public base URL, e.g. `https://jobrun.ng` |
| `ENABLE_DEV_LOGIN` | Dev only | `true` to show one-click test logins (ignored in production) |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Optional | Google OAuth. Redirect URI: `{APP_URL}/api/auth/callback/google` |
| `RESEND_API_KEY` / `EMAIL_FROM` | Production | Sending domain must be verified in Resend |
| `S3_*` | Phase 2+ | Any S3-compatible bucket (R2, S3, Wasabi). Keep the bucket private |
| `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` | Phase 4+ | Use test keys until launch |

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

The full guide comes in phase 7. In short: deploy to Vercel or any Node 22 host, use managed Postgres (Neon or Supabase), set the environment variables above, and run `npm run db:migrate` on each release. Never run `db:seed` in production.
