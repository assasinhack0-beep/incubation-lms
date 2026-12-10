# Moving Supabase from Tokyo to Mumbai

A Supabase project can't change region. You **create a new project in Mumbai (`ap-south-1`)**, build it from the
migrations in this repo, copy the data across, then point Netlify at it. Nothing project-specific is in the code or
the SQL. The only project-specific values are the two Netlify env vars, the two Edge Function secrets, and one button
in the app.

This whole procedure was rehearsed on a local copy: empty database → all 13 migrations → load users + data. Every row
count matched, and existing passwords still worked.

**Time:** about 1 hour. Students can't use the app for about 15 minutes (steps 4–8). Do it outside class hours.

**You need:** a computer with PostgreSQL 17 client tools (`pg_dump`, `psql`). On Windows, install "PostgreSQL 17" and
tick only "Command Line Tools". On Mac: `brew install postgresql@17`. You also need both projects' database passwords.
Type them into your own terminal only, never into a chat.

---

## 1. Create the Mumbai project
1. supabase.com/dashboard → **New project** → name `incubation-lms`, region **South Asia (Mumbai)**, same plan as now.
   Write down the new **database password** (keep it private).
2. Note the new **Project URL** (`https://<new-ref>.supabase.co`) and the **anon / publishable key**:
   Project Settings → API.

## 2. Build the database from the migrations
SQL Editor → paste and **Run** each file in `supabase/migrations/`, **in this order**, one at a time:

```
20261209000000_init.sql
20261210000000_attendance_push.sql
20261211000000_super_admin.sql
20261212000000_attendance_rules.sql
20261213000000_batch_scope.sql
20261214000000_avatars.sql
20261215000000_hardening.sql
20261216000000_ai_review.sql
20261217000000_reports.sql
20261218000000_batch_schedules.sql
20261219000000_placement.sql
20261220000000_student_watch.sql
20261221000000_region_ready.sql
```

They switch on `pg_cron` and `pg_net` themselves and create the three scheduled jobs (reminders, AI queue, student
watch) and the private `avatars` bucket.

## 3. Edge Functions and secrets (new project)
1. Edge Functions → **Deploy new function** → name `push` → paste `supabase/functions/push/index.ts` → **Verify JWT off**.
2. Same for `ai-review` (`supabase/functions/ai-review/index.ts`), **Verify JWT off**.
3. Edge Functions → **Secrets**. Ameen pastes these himself:
   - `VAPID_PRIVATE_KEY`: the **same** private key as in Tokyo. Then every phone that already allowed notifications
     keeps working. If the key is lost, skip it and do step 9.2 instead.
   - `GROQ_API_KEY`: the same Groq key (or a new one from console.groq.com → API Keys).

## 4. Freeze the old project
Tell trainers and students the app is down for ~15 minutes. Then, on the **Tokyo** project, in the SQL Editor:
```sql
select cron.unschedule(jobname) from cron.job where jobname like 'incubation-lms-%';
```
This stops reminders and auto-absent there while the copy runs. Tokyo stays as the backup, so don't delete it yet.

## 5. Copy users and data out of Tokyo
Both connection strings come from the **Connect** button at the top of each project → **Session pooler** URI (copy it
from there; the host names below are only examples). Set them in **your own terminal** (with the password filled in):

```bash
export OLD_DB='postgresql://postgres.<old-ref>:<password>@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres'
```

```bash
export NEW_DB='postgresql://postgres.<new-ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres'
```

Users (logins, password hashes, two-step codes):

```bash
pg_dump "$OLD_DB" --data-only --no-owner --no-privileges -t auth.users -t auth.identities -t auth.mfa_factors -f auth.sql
```

App data. The temporary tables (rate limits, job log, sent notifications) are left out on purpose:

```bash
pg_dump "$OLD_DB" --data-only --no-owner --no-privileges -n public -T public.rate_limits -T public.schedule_log -T public.notification_queue -f public.sql
```

## 6. Load them into Mumbai
Create `pre_load.sql` with this one line. The migrations already made a default settings row and default class
times, and the Tokyo rows replace them:
```sql
truncate public.app_settings, public.batch_schedules;
```
Then load everything in **one transaction**, so it all goes in or nothing does. Triggers are off while loading:

```bash
psql "$NEW_DB" -v ON_ERROR_STOP=1 --single-transaction -f pre_load.sql -c "set session_replication_role = replica" -f auth.sql -f public.sql
```

Check that the numbers match. Run this on **both** projects; the six numbers should be identical:
```sql
select (select count(*) from auth.users) users, (select count(*) from public.profiles) profiles,
       (select count(*) from public.task_progress) progress, (select count(*) from public.attendance) attendance,
       (select count(*) from public.audit_log) audit, (select count(*) from public.outreach_logs) outreach;
```

Photos aren't copied (they're small and quick to re-upload). So the app doesn't try to load missing files, run this
on the **new** project:
```sql
update public.profiles set avatar_version = null where avatar_version is not null;
```

## 7. Point the app at Mumbai
1. Netlify → Site configuration → **Environment variables**:
   - `VITE_SUPABASE_URL` = `https://<new-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = the new anon / publishable key
2. Deploys → **Trigger deploy → Clear cache and deploy site**.

The security headers already allow any `*.supabase.co` project, so `netlify.toml` needs no change.

## 8. New project: Auth settings (dashboard)
Same as the old project; see `docs/SECURITY.md` → "Dashboard switches":
- Authentication → URL Configuration → **Site URL** = the Netlify address, plus the same Redirect URLs.
- Authentication → Sign In / Providers → Email: **public sign-ups off**. Password rules and leaked-password check as
  in SECURITY.md. **MFA (TOTP) on.**
- Custom SMTP / email templates, if Tokyo had them.
- Advisors → Security Advisor → **Rerun**. The result should match SECURITY.md.

## 9. Switch the server jobs on (in the app)
1. Sign in as the super admin. Everyone has to sign in again once, because the new project has new keys.
   Passwords and two-step codes are unchanged.
2. **Settings** → the yellow card **"Connect the server jobs to this project"** → **Use this project**. This
   points pushes, reminders, AI review and the student watch at Mumbai. The copied settings still point at Tokyo
   until you press it.
3. Settings → Notifications → **Send test**.
   - If the old VAPID key was **not** available in step 3: Settings → Push → **Generate new keys**, paste the new
     private key as `VAPID_PRIVATE_KEY`, and ask everyone to switch notifications on again once.
4. Settings → AI review → **Sync task texts** (copies the roadmap texts the AI reads).

## 10. Check, then retire Tokyo
- A student signs in, marks attendance at the center, and ticks a task.
- A trainer sees it on the dashboard; Reports open; Student watch → **Check now** works.
- After a week without problems, pause or delete the Tokyo project (Project Settings → General).
- Update `docs/NOTES.md` (project ref) and the README's "Production project" line to the new ref.

### If something goes wrong
Nothing was changed in Tokyo except the paused jobs. To go back:
1. Set the Netlify env vars back to the Tokyo values and redeploy.
2. On Tokyo, in the SQL Editor, start its three jobs again:
   ```sql
   select cron.schedule('incubation-lms-schedules', '*/5 * * * *', 'select public.run_schedules()');
   select cron.schedule('incubation-lms-ai', '*/5 * * * *', 'select public.ai_tick()');
   select cron.schedule('incubation-lms-watch', '*/5 * * * *', 'select public.watch_tick()');
   ```
