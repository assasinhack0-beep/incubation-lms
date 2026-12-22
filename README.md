# Incubation LMS

Career roadmaps for the AI era + progress tracking for an incubation center.
Students follow a level-by-level roadmap for their field, submit proof of work, and unlock the next level once
a trainer approves it. Trainers see everyone's progress, review submissions, and manage accounts.

**Stack:** React 19 + Vite + TypeScript + Tailwind v4 + TanStack Query + Motion, Supabase (Postgres, Auth, RLS).

---

## What's inside

### 8 roadmaps, rebuilt for the AI era
Web Development · Digital Marketing · Graphic Designing · AI Engineer · AI Automation (no-code + code) ·
App Development · Social Media & Personal Branding · Content Creation.

Every roadmap has the same backbone:

1. **Foundations first.** Learn the core skill, with explicit rules for using AI as a tutor, not a shortcut.
2. **Build levels** with real, deployed projects and proof links reviewed by a trainer.
3. **AI-skills level:** how professionals in that field use AI tools today (and how to check AI output).
4. **Career levels:** personal brand & LinkedIn, interview prep, a weekly job-hunt system (Indeed, LinkedIn, Rozee.pk)
   including a "market radar" task where students report the skills they see in job ads.
5. **Outreach Engine:** earn when the job market is slow. 100 personal *touches* a day, spread across channels
   so no account gets restricted (see below), with a daily tracker.

Each level shows **"How AI changes this level"** and each roadmap explains **why it differs from a traditional one**.

#### Why "100 touches", not "100 DMs on one app"
Research (Dec 2026) showed LinkedIn throttles invitations at roughly 100/week (~20/day), Instagram restricts
accounts sending many similar DMs (20–30 personal DMs/day is the safe range), and a warmed-up cold-email inbox
should send ~25–30/day (new domains need 2–4 weeks of warm-up). So the daily 100 is split:

| Channel | Daily target |
|---|---|
| LinkedIn connection requests (with note) | 20 |
| LinkedIn DMs to accepted connections | 15 |
| Instagram / Facebook / WhatsApp Business DMs | 25 |
| Cold emails (after warm-up) | 25 |
| Follow-ups | 10 |
| Proposals / comments (Upwork, Fiverr, groups) | 5 |

The level also covers who to target per field, a message formula, a value-first asset, timing (including
PKT evening for US/UK clients), a 3-step follow-up sequence, and discovery calls.

### Roles
- **Student:** sees only their own roadmap, progress, XP, rank, streak, attendance and outreach tracker.
- **Trainer (admin):** dashboard of all students (sorted by who needs attention), any student's roadmap and outreach,
  browse all roadmaps. Everything else depends on the permissions the super admin gives them:
  add students · edit students · delete students · reset student passwords · review work · manage attendance ·
  send announcements · app settings (attendance location, push setup). Pages and buttons they may not use are hidden.
- **Super admin:** everything, plus the only one who can add, edit, delete, promote or demote trainers and admins,
  change roles and permissions, and read the **Audit log** (who changed what, kept for a year).
  There is always at least one active super admin, and nobody can delete, demote or pause themselves.

Access rules are enforced **in the database** (Row Level Security + checks inside each function), not just in the UI.
Students can never approve their own work, read other students' data, or change their own role or field.

### Progress & gamification
- Tasks are either self-checked (reading/practice) or need **proof** (a link or a written answer) that a trainer approves.
- A level unlocks only when every task in the previous level is done/approved.
- XP per task, ranks (Rookie → Explorer → Builder → Pro → Job-Ready → Legend), day streaks, a level-complete
  celebration, and confetti when you hit 100 outreach touches.

### Attendance with a location lock
- A trainer stands at the center and taps **Settings → Attendance location → Use my current location**, then sets the
  radius (default 150 m), the place name, the class days and an optional daily time window (Pakistan time).
- Students tap **Mark attendance** on their home screen. The phone's GPS reading is sent to a database function
  (`mark_attendance`) that does the distance check itself (haversine formula). It refuses when the student is
  outside the radius ("You are 420 m away"), when the GPS accuracy is worse than the radius, outside the time window,
  on a day without class, or when today is already recorded. One record per student per day.
- Only the date, time, distance and accuracy are stored. Coordinates are never saved, and students never see the
  center's exact coordinates.
- **Time out (check-out):** after marking in, students tap **Time out** before they leave. The server applies the same
  radius and accuracy rules, allows it once per day on class days, and stores only the time, distance and
  accuracy (no location history). Timing out before the end time (batch end, or the student's own leave time
  from custom timings) counts as **left early**; 4+ in a calendar month gives a **Leaves early** badge (batch-scoped,
  resets monthly, like Late comer). About 15 minutes before the end time a push reminds anyone who has not timed
  out; 30 minutes after it, they are stamped **No time-out** (still present, never absent). Trainers with the
  attendance permission set, change or clear a time out with a note in the day editor (audit-logged). In/out
  times and hours show on the calendar, the Attendance list, the student page and reports (CSV included).
- Trainers get an **Attendance** page (today's present/absent list by batch, a monthly grid with % per student,
  tap any day to mark present / absent / leave with a note, CSV export). Attendance % (last 30 days) shows on the
  dashboard cards and on each student's page, which also has a calendar.
- **Honest limit:** browser GPS can be faked with developer tools or "fake GPS" apps. Treat it as a deterrent that
  makes cheating deliberate, not as proof. Spot-check with a quick head count now and then.

### Installable app (PWA)
- Students and trainers can install the site as an app (Android/desktop: **Install the app** prompt; iPhone: Safari →
  **Share → Add to Home Screen**, shown step by step in the app).
- A small service worker caches the app shell. Pages are always fetched fresh when online (so a deploy is picked up
  right away); hashed files are cached forever. Supabase requests are never cached.
- Same pages and actions on every screen: the phone / installed-app bottom bar is built from the same list as the
  desktop sidebar. Up to 5 pages show as tabs; with more, the first 4 are tabs and **More** opens the rest (with
  their counts). Tables that are wide on a computer (People, Reports) become cards on phones.

### Push notifications
- Opt-in per device after login, and per type in **Settings → Notifications**.
- Students: attendance reminder when the window opens, "streak ends tonight" at 8 PM, task approved / changes
  requested / trainer feedback, level unlocked, announcements.
- Trainers: new submissions (batched, at most once an hour, 8 AM–10 PM), a daily summary after attendance closes
  (who is absent, who has had no activity for 3 days), and announcements meant for them.
- **Announcements:** to all students, a batch or a field, to trainers (all, or those of one batch), to everyone,
  or to one person (searchable). Trainers write to their own students and to the super admin; only the super admin
  writes to trainers. Students see them on the home screen, trainers in a dashboard card (unread count, Mark as
  read); the Sent list shows who it went to and "Read by X of Y".
- **iPhone:** notifications only work after installing to the Home Screen (iOS 16.4+), then turning them on inside the app.
- How it works: the database queues notifications (triggers + one `pg_cron` job every 5 minutes) and calls the
  `push` Edge Function, which encrypts and delivers them (Web Push with VAPID, no third-party service). Free-plan
  friendly: a few hundred function calls a month.

---

## Setup (about 10 minutes)

### 1. Database (Supabase)
Production project: `incubation-lms` (`https://vfjzygwfhyqtwcneifhu.supabase.co`). The SQL below has already been run there.

1. Open your Supabase project → **SQL Editor** → **New query**.
2. Paste the whole of [`supabase/migrations/20261209000000_init.sql`](supabase/migrations/20261209000000_init.sql) and click **Run**.
   It is safe to run again later (for example after an update).
3. Create the first trainer account. In a new SQL query, run (with your details):
   ```sql
   select public.bootstrap_admin('you@example.com', 'a-strong-password', 'Your Name');
   ```
   Use the app to add the second trainer and all students after that.
4. **Turn off public sign-ups:** Authentication → Sign In / Providers → disable **"Allow new users to sign up"**.
   Accounts are created only by trainers inside the app.

5. **Attendance + notifications:** paste and run
   [`supabase/migrations/20261210000000_attendance_push.sql`](supabase/migrations/20261210000000_attendance_push.sql)
   the same way (safe to re-run). It enables `pg_cron` and `pg_net`, which are available on the free plan.
6. **Push function:** Edge Functions → **Deploy a new function → Via Editor**, name it exactly `push`, replace the
   code with [`supabase/functions/push/index.ts`](supabase/functions/push/index.ts), and deploy. Then open the
   function's settings and turn **off "Verify JWT"** (the database calls it without a login; calling it only sends
   what the database has queued).
   CLI alternative: `npx supabase functions deploy push --no-verify-jwt`.
7. **Keys:** in the app, as a trainer: **Settings → Push notifications setup**, enter a contact email, **Generate keys**.
   The app saves the public key and shows the private key once. Paste it in Supabase → **Edge Functions → Secrets**
   as `VAPID_PRIVATE_KEY`. Then turn notifications on in **Settings → Notifications** and press **Send test**.
   The setup card shows devices, pushes sent and the last error, if any.
8. **Attendance:** at the center, **Settings → Attendance location → Use my current location** → Save.
9. **Super admin + permissions:** paste and run
   [`supabase/migrations/20261211000000_super_admin.sql`](supabase/migrations/20261211000000_super_admin.sql)
   (safe to re-run). It makes `assasinhack0@gmail.com` the super admin (edit the email in the file for your own
   install) and, on its first run, gives existing trainers every permission, so nothing changes for them until the
   super admin adjusts it under **People → Edit**.
10. **Attendance rules + leave:** run
   [`supabase/migrations/20261212000000_attendance_rules.sql`](supabase/migrations/20261212000000_attendance_rules.sql).
   First run sets class days Mon–Thu, 3:00–9:00 PM, late after 3:20 PM (all editable in Settings).
11. **Batch-scoped trainers:** run
   [`supabase/migrations/20261213000000_batch_scope.sql`](supabase/migrations/20261213000000_batch_scope.sql).
   Existing trainers keep both batches; the super admin narrows them under **People → Edit → Looks after**.
12. **Profile photos:** run
   [`supabase/migrations/20261214000000_avatars.sql`](supabase/migrations/20261214000000_avatars.sql).
   It creates the private `avatars` Storage bucket and its access rules. Students add a photo in **Settings**.
13. **Security pass:** run
   [`supabase/migrations/20261215000000_hardening.sql`](supabase/migrations/20261215000000_hardening.sql),
   then follow the dashboard switches in [`docs/SECURITY.md`](docs/SECURITY.md) (sign-ups off, password rules,
   leaked-password check, two-step login).
14. **AI review (Groq):** run
   [`supabase/migrations/20261216000000_ai_review.sql`](supabase/migrations/20261216000000_ai_review.sql).
   Deploy the Edge Function `ai-review` (Edge Functions → Deploy new function → name `ai-review`, paste
   [`supabase/functions/ai-review/index.ts`](supabase/functions/ai-review/index.ts), **turn Verify JWT off**;
   calling it only works through jobs the database already queued). Create a key at console.groq.com → API Keys and paste it yourself under
   Edge Functions → Secrets as `GROQ_API_KEY`. Then **Settings → AI review** in the app → turn it on.
   Per-task modes (auto / assist / manual) are in **Roadmaps**.
15. **Reports:** run
   [`supabase/migrations/20261217000000_reports.sql`](supabase/migrations/20261217000000_reports.sql).
   Trainers then get **Reports** (all students, by month, batch and field) and a **Report** button on each
   student. **CSV** downloads a spreadsheet; **Print / PDF** opens the print dialog, where "Save as PDF" saves it.
16. **Class times per batch:** run
   [`supabase/migrations/20261218000000_batch_schedules.sql`](supabase/migrations/20261218000000_batch_schedules.sql).
   It starts Boys at 3:00–9:00 PM (late after 3:20, reminders 3:00 and 3:10) and Girls at 9:00 AM–3:00 PM (late
   after 9:20, reminders 9:00 and 9:10), Mon–Thu. Change them in **Settings → Class times per batch**; each trainer
   with the settings permission sees only their own batch.
17. **Set a student's level (placement):** run
   [`supabase/migrations/20261219000000_placement.sql`](supabase/migrations/20261219000000_placement.sql).
   On a student's page, **Set current level** moves them to any level; earlier levels count as done (marked as a
   placement in reports). The super admin can always do it; give trainers the new **Set a student's current level**
   permission under People.
18. **Student watch:** run
   [`supabase/migrations/20261220000000_student_watch.sql`](supabase/migrations/20261220000000_student_watch.sql)
   and **re-deploy `ai-review`** with the new [`index.ts`](supabase/functions/ai-review/index.ts) (same function,
   it now also writes the watch summary; Verify JWT stays off). Every evening at 9:30 PM each trainer gets one push and a
   **Student watch** card on the dashboard: students who are slipping and why (no activity, absent days in a row, late,
   work sent back, outreach dropping). With AI review on, Groq adds a short summary and a next step per student; it gets
   numbers only, never names. Time and thresholds: **Settings → Student watch**.
19. **Project address (region-ready):** run
   [`supabase/migrations/20261221000000_region_ready.sql`](supabase/migrations/20261221000000_region_ready.sql).
   Nothing project-specific is hard-coded any more. On a new project, Settings shows **"Use this project"** once to
   connect pushes, reminders and AI. Moving region: [`docs/MIGRATE_REGION.md`](docs/MIGRATE_REGION.md).
20. **App errors log:** run
   [`supabase/migrations/20261222000000_client_errors.sql`](supabase/migrations/20261222000000_client_errors.sql).
   When something unexpected breaks for someone, the app notes the page and the error (no names, emails or form
   contents), at most 20 per person per 10 minutes, kept 30 days. The super admin reads them under
   **Audit log → App errors**. Without this SQL the app works the same, it just keeps nothing.
21. **Custom timings per student:** run
   [`supabase/migrations/20261223000000_student_timings.sql`](supabase/migrations/20261223000000_student_timings.sql).
   On a student's page, **Class timing** (needs "manage attendance" for that batch) sets their own arrival,
   late-after and leave time per class day, an optional date range and a reason. Marking, late, both reminders
   (moved to their arrival time) and auto-absent then use it; outside the dates the batch timing applies again.
   A **Custom timing** badge shows on the student page, the attendance list and reports. Every change is audited.
22. **Plain text, no emoji:** run
   [`supabase/migrations/20261224000000_plain_text.sql`](supabase/migrations/20261224000000_plain_text.sql).
   Push notification titles and the Student watch summary come without emoji. Without it the app still hides
   them on screen, but phone notifications keep the old emoji.
23. **Certificates:** run
   [`supabase/migrations/20261225000000_certificates.sql`](supabase/migrations/20261225000000_certificates.sql).
   Then, as super admin, **Settings → Certificates**: organisation name, logo, the head signatory and the Boys and
   Girls trainers (name, title, optional signature image). A student who finishes every level gets a certificate
   straight away (turn off "Issue automatically" to issue them yourself) and a notification; the **Certificate**
   page shows a locked preview with progress until then. Trainers need the new **Certificates** permission to see
   **Certificates** (ready to issue, issued, in progress), issue, re-issue after a name fix, or revoke with a
   reason. Downloads: PDF (A4, real text) and PNG, plus **Add to LinkedIn**. Anyone can check a certificate at
   `/verify/<ID>` (the QR code on it opens that page).
24. **Announcements to trainers and to one person:** run
   [`supabase/migrations/20261226000000_staff_announcements.sql`](supabase/migrations/20261226000000_staff_announcements.sql).
   Adds the new audiences (All trainers, Trainers of Boys / Girls batch, Everyone, A specific person) with the
   sending rules in the database, the reads table behind "Read by X of Y", and labels for older announcements.
   Without it the app still loads, but the trainer card and the new audiences do not work.
25. **Sign in with username or email:** run
   [`supabase/migrations/20261227000000_usernames.sql`](supabase/migrations/20261227000000_usernames.sql), then
   deploy the Edge Function **`login`** from [`supabase/functions/login/index.ts`](supabase/functions/login/index.ts)
   with **Verify JWT turned off** (people call it before they are signed in; it needs no secrets). Every account
   gets a username (existing ones from their email: ameen@... becomes `ameen`); Add / Edit person suggest one from
   the name and check it live, and email becomes optional. Accounts without an email use an internal address
   `u-<id>@users.lms.brandwings.online` that is never shown or emailed. Sign-in takes an email or a username.
   If many students sign in from one network at the same time, raise "Rate limit for sign-ins" under
   Authentication, Rate Limits in Supabase if they see "Too many tries".
26. **Student self sign-up:** run
   [`supabase/migrations/20261228000000_student_signup.sql`](supabase/migrations/20261228000000_student_signup.sql),
   then deploy the Edge Function **`signup`** from [`supabase/functions/signup/index.ts`](supabase/functions/signup/index.ts)
   with **Verify JWT turned off** (people call it before they have an account; it needs no secrets). Keep
   **Authentication → Sign In / Providers → "Allow new users to sign up" OFF**: accounts are made only by this
   function. Sign-up starts OFF; the super admin turns it on in **Settings → Student sign-up** (join code, approval,
   fields and batches offered) and off again once everyone has joined. With approval on, trainers who can add
   students approve or reject in **People → Pending sign-ups** (dashboard card and People badge show the count).
27. **Boys / Girls separation:** run
   [`supabase/migrations/20261229000000_batch_separation.sql`](supabase/migrations/20261229000000_batch_separation.sql).
   No Edge Function redeploy. **Settings → Student sign-up** now has a **Boys code** and a **Girls code** (each can be
   switched off or renewed); the code puts the student in that batch. The old single code becomes the Boys code,
   and a new Girls code is made, so check both and share each one only with its batch. Trainers now see only
   trainers who share a batch with them.
28. **Fully automatic AI review:** run
   [`supabase/migrations/20261230000000_ai_full_auto.sql`](supabase/migrations/20261230000000_ai_full_auto.sql),
   then **redeploy the Edge Function `ai-review`** from [`supabase/functions/ai-review/index.ts`](supabase/functions/ai-review/index.ts)
   (Verify JWT still off, no new secrets). The switch **Settings → AI review → Fully automatic** starts OFF and only
   the super admin can turn it on. While on, the AI decides every link and written task (except tasks set to
   "manual"), opens public pages, and sends back private links and suspicious answers; trainers spot-check in
   **Review → Check AI decisions** and can override any decision.
   Optional: add an Edge Function secret **`GITHUB_TOKEN`** (a fine-grained token with no permissions, it only reads
   public repositories) so the AI can read more than about 30 GitHub submissions an hour (each uses 2 API calls; files come from raw URLs).
29. **Attendance time out (check-out):** run
   [`supabase/migrations/20261231000000_time_out.sql`](supabase/migrations/20261231000000_time_out.sql).
   No Edge Function redeploy. It adds the time-out columns, `time_out` / `admin_set_time_out`, the Leaves early list,
   hours in reports, and a pg_cron job `incubation-lms-timeout` (every 5 min: reminder, then the No time-out stamp).
   The app works before this SQL is run (it simply hides Time out).
30. **AI review fixes:** run
   [`supabase/migrations/20270101000000_ai_review_fixes.sql`](supabase/migrations/20270101000000_ai_review_fixes.sql),
   then **redeploy the Edge Function `ai-review`** (Verify JWT still off, no new secrets; `GITHUB_TOKEN` stays optional).
   Every Groq request now stays under ~7000 tokens (free tier: 8000 a minute); a request that is still too large is
   retried at once with README + file list only. Links that open but cannot be read (JavaScript-only sites, files,
   too large) are approved and flagged **Not AI-checked** (filter in **Review → AI checks**); only truly broken links
   (404, private, sign-in) are sent back, with specific steps for n8n, Google files and GitHub. The AI never asks
   for screenshots. Link tasks get an optional **What did you build?** note for the AI and trainers. To re-run old
   failed or screenshot-rejected reviews after deploying, use **Ask AI** on the task (or resubmit).
31. **Live fixes (attendance accuracy, faster first load):** run
   [`supabase/migrations/20270102000000_live_fixes.sql`](supabase/migrations/20270102000000_live_fixes.sql).
   No Edge Function changes. Mark-in and time out now accept a location reading accurate to ±greatest(radius, 100) m
   (laptops on Wi-Fi location report ±50–100 m), and the distance must still be within the radius; Settings warns
   when the radius is under 100 m. Adds `boot_data()`, which returns the first screen's data in one request (the app
   falls back to separate requests until this SQL is run). After a deploy, a page whose code file is gone clears the
   cached app files and reloads once instead of crashing. A code file that fails to load is retried (the last try
   fresh from the server); a file that keeps failing is logged in **client_errors** as "Load failed …" with the file,
   the browser's message, whether a service worker was active, and the browser, then the app resets its service
   worker and reloads once.

### 2. Frontend (Vercel)
Live: **https://lms.brandwings.online** (Vercel project `incubation-lms`, auto-deploys `main`; the
`incubation-lms.vercel.app` project address keeps working).
1. In Vercel: **Add New → Project → Import** this GitHub repo. Framework preset **Vite**; build command
   `npm run build`; output directory `dist`. `vercel.json` sets these too, plus SPA routing, a real 404 for
   missing `/assets` files, long-term caching of assets and the full security headers (CSP etc.).
2. Project Settings → **Node.js Version: 22.x** (Vite 8 needs Node 20.19+ / 22.12+).
3. Project Settings → **Environment Variables** (Production and Preview):
   - `VITE_SUPABASE_URL`: the Supabase Project URL (`https://<project-ref>.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY`: the **anon / publishable** key (never the service_role / secret key)
   - `VITE_PUBLIC_URL` (optional): the portal's public address for certificate QR codes, verify links and
     shared login details. Leave it unset: the app uses the address it is open on, and on a `*.vercel.app`
     address it uses `https://lms.brandwings.online`. Set it only if the domain changes and old links must still
     print the new one.
4. Deploy. Vite reads these at build time, so after changing them redeploy (Deployments → ⋯ → Redeploy).
5. Supabase → Authentication → URL Configuration → **Site URL**: `https://lms.brandwings.online` (add the old
   `https://incubation-lms.vercel.app` under Redirect URLs while people still use it).
6. Custom domain: Vercel → Project → Settings → **Domains** → add `lms.brandwings.online` and set the DNS record it
   shows at the registrar. Once it says Valid, you can make `incubation-lms.vercel.app` redirect to it there.
   No code change is needed for a new domain.

(`netlify.toml` is kept with the same rules; the old Netlify site is frozen and no longer deployed.)

### Local development
```bash
npm install
cp .env.example .env.local   # fill in your Supabase URL + anon key
npm run dev
```
Or run a local Supabase with Docker: `npx supabase start`, then `npx supabase migration up`.

---

## Architecture: built not to hit limits

The free Supabase plan includes 5 GB uncached egress a month. A design that reloads everything on every click can
burn that with 30 users; this one is designed to stay far below it.

- **Roadmap content lives in code, not the database.** ~110 KB of roadmap text (about 45 KB gzipped) is shipped as static, code-split
  JS chunks from the hosting CDN (Vercel) with `Cache-Control: immutable`. A student downloads only their own track, once.
  Database egress for content: **zero**.
- **The database stores only small rows:** one row per task a student completes, one row per outreach day.
- **One request per screen.** The trainer dashboard is a single RPC (`admin_overview`) returning aggregated rows
  per student, not one request per student.
- **Client cache with TanStack Query:** long `staleTime`, no refetch on window focus or reconnect, mutations patch
  the cache (optimistic updates) instead of refetching lists. Trainers have explicit Refresh buttons.
- **No realtime subscriptions** (not needed; they are the most expensive feature).
- **Throttled "last seen":** at most one write per user every 10 minutes.
- **Route-level code splitting:** students never download admin code.
- **RLS policies** wrap `auth.uid()` in `select` so Postgres evaluates it once per query, with indexes on the
  hot paths (pending reviews).
- Users are created by a `SECURITY DEFINER` SQL function, so there are no Edge Functions to deploy and no service key
  anywhere in the frontend.

- **Paged lists:** announcements (20 at a time), audit log (50), attendance past the 1000-row API cap.
  The dashboard reads a slim attendance column set (status only) for its 30-day percentages.
- **Static files:** hashed JS/CSS cached for a year (`immutable`), HTML and service worker always re-checked,
  manifest cached a day and icons a week. The service worker serves the app shell offline and never caches API calls.

**Measured egress** (JSON sizes from the real API, before gzip, so an upper bound) for 30 students and 2 trainers:

| Who | Per app open | Per day (typical) |
| --- | --- | --- |
| Student | ~20 KB (profile, progress, 40 days of attendance, announcements); ~36 KB with the outreach page | ~60–110 KB (3 opens) |
| Trainer | ~85 KB dashboard (30-student overview + review queue + 30-day attendance); attendance month grid ~160 KB when opened | ~0.5 MB |
| **Total** | | **~3–4.5 MB/day → ~100–135 MB/month, about 2–3% of the free 5 GB** |

Push notifications are sent by the Edge Function (~4 KB each to the browser's push service), well inside the
free 500,000 invocations a month. App files come from Vercel's CDN, not Supabase: about 260 KB gzipped on first
visit, then cached.

> Note: Supabase pauses free projects after 7 days with no activity. During holidays, log in once a week or upgrade to Pro.

---

## Editing the roadmaps

Roadmaps are TypeScript files in [`src/content/tracks/`](src/content/tracks). Career levels shared by every field
(LinkedIn, interviews, job hunt, outreach) are generated in [`src/content/shared.ts`](src/content/shared.ts) with
field-specific details.

**Rule:** task IDs are based on position (`web.react.3`). To keep students' progress, only **add** tasks at the
end of a level and only add new levels at the end, or add `retired: true` to a task instead of deleting it.
Push to GitHub and Vercel redeploys automatically.

## Project structure
```
src/
  content/          roadmap data (types, shared career levels, 8 tracks)
  lib/              supabase client, perms, progress + attendance maths, PWA/push helpers
  lib/queries/      data layer: TanStack Query hooks per domain (keys + egress rules in keys.ts)
  auth/             session + profile
  components/       layout, ui kit, roadmap path, level/ (task cards), attendance/, prompts/ (install, push)
  pages/student/    home, level, outreach, settings
  pages/admin/      dashboard, review queue, student detail, users/ (people), attendance/, setup/, audit log
supabase/migrations backend SQL, one file per release (run in order)
supabase/functions  push (Web Push sender)
```
Components stay under 200 lines (`npm run lint`, ESLint `max-lines`): UI is split into small presentational
pieces, data access lives in `lib/queries`, and logic in hooks.
