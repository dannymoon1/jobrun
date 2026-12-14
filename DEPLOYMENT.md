# Deploying JobRun

This guide takes JobRun from a laptop to a live site. Budget about two hours the first time, most of it waiting for DNS and account approvals.

## 1. Choose where it runs

JobRun is a standard Next.js 16 app with a Node runtime. It has no background workers or cron jobs, because billing state comes from Paystack webhooks and access is calculated on each request.

| Option | Good for | Watch out for |
|---|---|---|
| **Render, Railway or Fly.io** (a Node web service). **Recommended.** | Long-lived server, normal database pooling, 10 MB uploads | You choose the instance size. 512 MB RAM is enough to start |
| **Vercel** | Zero-config Next.js hosting, preview deploys | Requests are capped at **4.5 MB**, so set `UPLOAD_MAX_MB=4`. Serverless means many small connection pools, so set `DB_POOL_MAX=2` and use a pooled database URL |

Pick a region close to Nigeria. Europe (London or Frankfurt) is usually the closest choice offered by these providers and by managed Postgres.

## 2. Services you need

| Service | What for | Free tier to start? |
|---|---|---|
| PostgreSQL 14+: **Neon**, **Supabase**, Render Postgres or similar | All data | Yes |
| **Cloudflare R2** (or AWS S3, Wasabi) | Uploaded files: CAC certificates, resources, submissions | R2 has no egress fees |
| **Resend** | Sign-in links and notifications | Yes (verify your domain) |
| **Paystack** | Payments | Test mode is free |
| **Google Cloud** (optional) | "Continue with Google" | Yes |
| A domain, e.g. `jobrun.ng` | Site and email sending | — |

## 3. Database

1. Create a Postgres database (e.g. a Neon project in the Frankfurt region).
2. Copy two connection strings:
   - **Direct** URL: used for migrations.
   - **Pooled** URL (Neon's `-pooler` host, or Supabase's port 6543): used by the app on serverless hosts. On Render or Railway the direct URL is fine for both.
3. Turn on daily backups or point-in-time recovery in the provider dashboard.

Migrations are plain SQL files in `db/migrations`, applied by `npm run db:migrate`. It's safe to run on every deploy, because applied migrations are skipped.

> **Never run `npm run db:seed` in production.** It wipes the database. It refuses to run when `NODE_ENV=production` unless forced.

## 4. File storage (Cloudflare R2)

1. In Cloudflare, go to R2 and create a bucket, e.g. `jobrun-files`. **Do not** enable public access.
2. Go to R2 → Manage API tokens and create a token with *Object Read & Write* on that bucket.
3. Set these variables:
   ```
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_BUCKET=jobrun-files
   S3_ACCESS_KEY_ID=…
   S3_SECRET_ACCESS_KEY=…
   ```

Files are never public. The app checks access, then hands out a download link that expires after 5 minutes. With AWS S3, leave `S3_ENDPOINT` empty and set the real region.

## 5. Email (Resend)

1. Add your domain in Resend and create the DNS records it shows (SPF, DKIM, and optionally DMARC). Wait until Resend shows the domain as *Verified*.
2. Create an API key and set:
   ```
   RESEND_API_KEY=re_…
   EMAIL_FROM="JobRun <no-reply@jobrun.ng>"
   ```
3. Send yourself a sign-in link to test. If it lands in spam, check the DMARC record and wait a day for the domain's reputation to build.

## 6. Google sign-in (optional)

Google Cloud Console → APIs & Services → Credentials → *Create OAuth client ID* (Web application).
- Authorised JavaScript origin: `https://jobrun.ng`
- Authorised redirect URI: `https://jobrun.ng/api/auth/callback/google`

Set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. The button appears only when both are set. Publish the OAuth consent screen, or only test users will be able to sign in.

## 7. Environment variables (production)

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (most hosts set this) |
| `APP_URL` | `https://jobrun.ng`, the public URL with no trailing slash |
| `DATABASE_URL` | Pooled URL on Vercel, direct URL elsewhere |
| `AUTH_SECRET` | `npx auth secret`. Keep it secret and stable: changing it signs everyone out and breaks file links |
| `RESEND_API_KEY`, `EMAIL_FROM` | From step 5 |
| `S3_*` | From step 4 |
| `PAYSTACK_SECRET_KEY` | `sk_live_…` at launch (`sk_test_…` before that) |
| `PAYSTACK_WEBHOOK_SECRET` | `whsec_…` if your Paystack dashboard shows one (recommended) |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Optional |
| `UPLOAD_MAX_MB` | `4` on Vercel; leave unset elsewhere (10) |
| `DB_POOL_MAX` | `2` on Vercel; leave unset elsewhere (10) |

**Do not set** `ENABLE_DEV_LOGIN` in production. It's ignored anyway when `NODE_ENV=production`.

## 8. Build and start

**Render / Railway (Node service):**
- Build command: `npm ci && npm run db:migrate && npm run build`
- Start command: `npm start`
- Health check path: `/api/health`

**Vercel:**
- Build command: `npm run db:migrate && npm run build`. Set `DATABASE_URL` for the build to the **direct** URL, either by overriding it for the build or by running migrations from your machine before each deploy.
- Everything else is automatic.

## 9. First admin

The seed doesn't run in production, so create your admin account once:

```bash
DATABASE_URL="<production direct url>" npm run admin:create -- you@jobrun.ng "Your Name"
```

Then sign in at `https://jobrun.ng/signin` with that email.

## 10. Paystack

### Test mode first
1. In the Paystack dashboard (test mode), go to Settings → API Keys & Webhooks.
   - Put the test secret key in `PAYSTACK_SECRET_KEY`.
   - Set the **Test Webhook URL** to `https://jobrun.ng/api/webhooks/paystack`.
2. Create the plans with `npm run paystack:plans`, or "Create Paystack plan" on `/admin/plans`.
3. Try a subscription and a 30-day pass with Paystack's test card and test bank transfer. Check `/admin/payments?view=webhooks`: each event should show ✓.

### Going live
1. Complete Paystack business verification (CAC documents and settlement account).
2. Switch the dashboard to **Live** and set the **Live Webhook URL** to the same address.
3. Replace `PAYSTACK_SECRET_KEY` with `sk_live_…` (and `PAYSTACK_WEBHOOK_SECRET` if used), then redeploy.
4. Live mode has different plan codes. On `/admin/plans`, click **Create Paystack plan** for Plus and Pro once. The test codes move to "older codes", which is harmless.
5. Make one real low-value payment, then refund it from the Paystack dashboard. Check the student's access appears, then disappears after the refund (passes end when refunded).

## 11. Before launch checklist

- [ ] A Nigerian data-protection lawyer has reviewed `/privacy` and `/terms` (the current text is a draft). Bump `PRIVACY_VERSION` and `TERMS_VERSION` in `src/lib/legal.ts` if the text changes.
- [ ] NDPA: name a Data Protection Officer contact in the privacy notice; register with the NDPC if your volume requires it; keep a record of your processors (database host, R2, Resend, Paystack, hosting) and their data-processing agreements.
- [ ] `support@` / `help@` mailbox exists (`src/config/brand.ts`).
- [ ] Backups are on and you've tried a restore once.
- [ ] Uptime monitor on `https://jobrun.ng/api/health`.
- [ ] Error monitoring: the app logs errors to stdout. Point your host's log drain at your monitoring tool, or add Sentry.
- [ ] Search Console: submit `https://jobrun.ng/sitemap.xml`.
- [ ] The first real companies are verified on `/admin/companies` and their simulations approved.
- [ ] Rename or rebrand if needed: edit `src/config/brand.ts` and the colour tokens in `src/app/globals.css`.

## 12. Operating it

| Task | How |
|---|---|
| Deploy a change | Push to `main`. CI runs lint, typecheck, unit tests, build and e2e. Your host deploys, and migrations run in the build step |
| Change the database | Edit `src/db/schema.ts`, run `npm run db:generate -- --name what_changed`, review the SQL, commit it |
| A student asks to be deleted | `/admin/users` → open the user → *Delete account* (same effect as their own Delete button) |
| Suspend abuse | `/admin/users` → *Suspend*. They're signed out everywhere immediately |
| A webhook failed | `/admin/payments?view=webhooks`. Paystack retries non-200 responses automatically. Errors in the follow-up step (for example, cancelling an old plan at Paystack) are listed there to finish by hand in the Paystack dashboard |
| Change prices or features | `/admin/plans`. After a price change, click *Create Paystack plan* |
| Scale up | Candidate search checks up to 500 matching students per query. Past tens of thousands of opted-in students, add a full-text index or a search service. Everything else is indexed SQL |

## 13. Security notes

- Every page, action and file download checks the role and content access on the server. `src/proxy.ts` is only a convenience redirect.
- Sessions are stored in the database. Suspending or deleting a user ends their sessions straight away.
- Paystack webhooks are verified on the raw body and processed idempotently. Access is never granted from the browser redirect alone.
- Uploads are checked by their actual contents and size, and stored privately under random keys.
- Security headers include a Content Security Policy (no third-party scripts), HSTS (production), `X-Frame-Options: DENY`, `nosniff` and a strict referrer policy.
- Sign-in, checkout, submissions, applications, invitations and data exports are rate-limited, using a table in Postgres (`rate_limit_buckets`).
