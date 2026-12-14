# Security checklist

What the code and migrations already enforce, and the few switches that live in the Supabase dashboard.

## Enforced in the database (migrations)
- **Row Level Security on every table.** Students read only their own rows; trainers read only students in
  their batches (`_my_student_ids()`); the super admin reads everything. No table grants anything to `anon`.
- **Every write that matters goes through a `SECURITY DEFINER` function** with `set search_path = ''` that checks
  the permission (`has_perm`) and the batch scope (`_staff_can_see`). Trigger functions and helpers cannot be
  called through the API (execute revoked).
- **Rate limits** (per person, `_rate_limit`): password resets 30/h, new accounts 100/h, deletions 50/h,
  attendance marking 12 per 10 min, leave requests 10/h, test pushes 5 per 10 min, photo changes 20/h, and more
  (see `20261215000000_hardening.sql`). Too many calls return "Too many requests" (code `P0429`).
- **Passwords set by trainers** (new accounts, resets) need 8+ characters with a letter and a number and must not
  be a common password. Passwords people choose themselves go through Supabase Auth (see below).
- **Two-step login (TOTP).** Trainers can turn it on in **Settings → Two-step login**. Once on, a session that
  only entered the password has **no trainer rights** in the database (`_aal_ok()`), not just in the app.
- **Photos:** private bucket, 100 KB max, WebP/JPEG only, people write only their own file.
- **Placement** (Set current level) needs its own permission, stays inside the trainer's batch, is checked again
  inside the progress guard, writes no reviewer, sends no AI review and is audited.
- **Student watch:** reports are readable only through `my_watch()` (own report, students still in the trainer's
  scope); the tables have no client access. Groq receives anonymised signals (S1, S2, … with numbers), never names,
  emails or ids; first names are put back inside the database. "Check now" is rate-limited (6 an hour).
- **Audit log** of every trainer action, readable by the super admin only.
- **App errors** (`client_errors`): only through `log_client_error` (signed-in, never raises, repeats folded, 20 per
  person per 10 min and 300 per hour overall, emails/long numbers scrubbed, 30-day retention) and
  `list_client_errors` (super admin only). Stores user id + page (ids replaced by `:id`) + message, nothing else.
- **Custom timings** (`student_schedules`, `student_schedule_days`): read by the student and staff who look after
  them; written only by `set_student_timing` / `clear_student_timing` (manage-attendance permission + batch scope,
  validated against the batch's class days and closing time, rate-limited, audited). `_timing()` is the single
  source of a student's times for a day (marking, late status, reminders, auto-absent).
- **AI review:** the Groq key lives only in Edge Function secrets. Student answers are sent as quoted data;
  instructions inside them are ignored and flagged, the model must answer in strict JSON, and anything unsure
  (low confidence, a site it cannot open, a possible injection) goes to a trainer instead of being decided.
  Only the service role can claim or finish AI jobs; every AI decision is in the audit log with its reasoning.
- **Certificates (item 17):** `certificates` is read-only for the student themself and staff in their batch scope;
  written only by `claim_certificate` (student, own, only when finished and automatic issue is on, never after a
  revoke), the completion trigger, and `issue_certificate` / `reissue_certificate` / `revoke_certificate`
  (`certificates` permission + batch scope, completion checked against the synced task list, rate-limited, audited).
  The public check `verify_certificate` (also signed out) returns only name, field, organisation, dates and
  Valid / Revoked; IDs are 50-bit random; it is limited to 30 checks a minute per network address (stored as a
  hash for a day) and 600 a minute overall. Logo and signature images live in the private `cert-assets` bucket
  (signed-in read, PNG only, 150 KB max, super admin upload, never overwritten); certificate settings are super
  admin only.
- **Announcements (item 18):** who may send to which audience is checked in the insert policy
  (`_ann_can_send`): only the super admin can address trainers, "Everyone" or any person; a trainer with the
  `announcements` permission reaches students in their batches, one student in scope, or a super admin. Each person
  reads only announcements addressed to them (plus, for staff, those for their own students); reads are stored per
  person and only the sender side sees "Read by X of Y" (`announcement_read_counts`, manage rights). Sends are
  rate-limited (40/h) and sends and deletes are audited.
- **Sign in by username (item 19):** there is no public username-to-email lookup. The `login` Edge Function looks
  the account up with the service role (`login_lookup`, not callable by anon or signed-in users), signs in with the
  password through Supabase Auth and returns only the session tokens, never the email. Unknown username and wrong
  password give the same answer in the same time (at least 800 ms). Failed attempts are limited per IP (30 in
  15 min, stored only as a hash) and per username (8 in 15 min, unknown usernames too), and two-step sign-in still
  applies. Usernames are changed only by staff with edit rights in scope (students) or the super admin (staff),
  and every change is audited. Accounts without an email get an internal address on a reserved subdomain that is
  never shown and cannot be entered as a real email.
- **Student self sign-up (item 22):** Supabase Auth public sign-ups stay off; the `signup` Edge Function makes
  accounts with the service role through `signup_check` / `signup_create`, which only the service role may call and
  which re-check everything: sign-up on, join code (one answer for "off" and "wrong code"), username and password
  rules (8+, upper, lower, digit, not a common one), field and batch offered. Limits: 20 failed tries per IP in
  15 min (IP stored only as a hash), 40 username checks per IP a minute, 60 new accounts per IP an hour, 300 new
  accounts and 1000 failures an hour/15 min overall. The live username check needs the join code too, so outsiders
  cannot probe usernames. The public `signup_status` returns only on/off, whether a code is needed and, while on,
  the fields and batches offered. The code is readable only by the super admin; the audit log says "changed",
  never the code. A pending account is inactive and a restrictive RLS policy on every table (and storage) gives it
  nothing but its own profile; approve / reject need "Add students" in the student's batch, and are audited.
- **Boys / Girls separation (item 23):** each batch has its own join code and the code alone decides the batch.
  A student reads only their own profile and photo, and only their batch's late comers and posts. A trainer reads
  only themselves, the super admin, trainers who share a batch, and the students of their batches: in table reads
  (RLS), in every function that lists people (`admin_overview`, reports, certificates, sign-ups, late comers, AI
  watch) and in photo storage. Only the super admin and trainers with both batches see both. Tested in
  t/separation.mjs (REST, RPC and storage, both directions).
- **AI opening links (item 24, fully automatic only):** the `ai-review` function fetches student links only over
  http/https on the default ports, without user names or passwords, refuses single-label and `.local`-style names,
  IP literals and names that resolve to loopback, private, link-local (cloud metadata), carrier-grade NAT,
  multicast or reserved addresses, re-checks every redirect (at most 3), stops after 8 s and 200 KB, and sends only
  the title, meta description and visible text (scripts and styles removed) to the model. A page that cannot be
  opened, and any text that tries to instruct the reviewer, get "request changes", never "approve". Turning it on is
  super admin only and audited (`ai.full_auto`); every AI decision stays in the audit log.

- **Attendance time out:** checked in the database like mark-in (radius, GPS accuracy, class day, after mark-in,
  once a day, rate limited). Only the time, distance and accuracy are kept; coordinates and location history are
  never stored. Trainer edits need the attendance permission and batch scope, and are audit-logged
  (`attendance.time_out`).

## Enforced by the host (vercel.json; netlify.toml has the same rules)
Content-Security-Policy (scripts only from the site, data only to `*.supabase.co`, no framing), HSTS,
`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy` (location for this site
only; camera, microphone, payment off), `Cross-Origin-Opener-Policy`.
The only inline scripts are two small ones in `index.html` (theme/no-flash + signed-in hint, and the
student "last screen" painter); each is allowed by its exact sha256 hash, never `'unsafe-inline'`. The build
(`scripts/check-csp.mjs`) fails if a hash in vercel.json/netlify.toml no longer matches, so vercel.json must
deploy together with the code. The sign-in page is prerendered at build time (no user data in it). The
"last screen" snapshot is stored only in the browser's localStorage, keyed by user id, at most 7 days old,
and cleared on sign-out.

## Dashboard switches (Ameen sets these once)
Supabase dashboard → your project:

1. **Authentication → Sign In / Providers → Email**
   - **Allow new users to sign up: OFF.** Accounts are created by trainers only.
   - **Minimum password length: 8**, **Password requirements: "Lowercase, uppercase letters and digits"**.
   - **Prevent use of leaked passwords: ON** (checks HaveIBeenPwned). This needs the Pro plan; on the Free plan
     the switch is greyed out and the Security Advisor keeps one warning about it. That is the only expected one.
2. **Authentication → Multi-Factor → Authenticator app (TOTP): Enabled** (it is on by default; check it).
   Then each trainer and the super admin: **Settings → Two-step login → Set up** in the app. Strongly
   recommended for everyone with trainer rights, and for the super admin especially.
3. **Authentication → Rate Limits:** the defaults are fine (sign-in attempts are limited per IP).
4. **Authentication → URL Configuration → Site URL:** the app's address, `https://lms.brandwings.online`.
5. **Database → Extensions → pg_graphql: disable** (the app does not use GraphQL; this removes an API surface).
6. **Edge Functions → Secrets:** only `VAPID_PRIVATE_KEY` and `GROQ_API_KEY`, pasted by Ameen.
   Never put a service_role / secret key into Vercel or any `VITE_` variable.
7. **Advisors → Security Advisor → Rerun.** Expected after all migrations: no errors; at most the leaked-password
   warning (Free plan) and "RLS enabled, no policy" **info** notes for internal tables (`schedule_log`,
   `rate_limits`, `notification_queue`), which is intended: only database functions use them.

## Things to keep doing
- New tables: enable RLS, revoke from `anon`, add policies that use `(select auth.uid())` and `_my_student_ids()`.
- New `SECURITY DEFINER` functions: `set search_path = ''`, check `has_perm` + `_staff_can_see`, add
  `_rate_limit` if it sends notifications or changes accounts, `revoke ... from public, anon`, then grant.
- No secrets in the frontend: only `VITE_SUPABASE_URL` and the anon/publishable key.
