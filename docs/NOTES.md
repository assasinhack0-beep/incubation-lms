# Working notes (for whoever continues this project)

## Live setup
- Hosting: Vercel https://lms.brandwings.online (project incubation-lms, also at incubation-lms.vercel.app;
  auto-deploys `main`, team Incubation, Hobby). Public links (certificate QR / verify, login details) come from
  `src/lib/publicUrl.ts`: VITE_PUBLIC_URL, else the open address, else the custom domain on *.vercel.app. Netlify
  (incubation-lms.netlify.app) is frozen on 6528b55 (credits used up); netlify.toml kept in sync with vercel.json.
- Supabase project ref `vfjzygwfhyqtwcneifhu`. SQL is run by hand in the SQL Editor, one migration file at a time
  (`supabase/migrations/*.sql`, all idempotent). Edge Function `push` deployed from the dashboard with Verify JWT OFF;
  secret `VAPID_PRIVATE_KEY` set by the super admin. Never ask for the service_role key.
- Super admin / main trainer: Ameen (assasinhack0@gmail.com).

## Migrations
1. `20261209000000_init.sql`: profiles, task_progress, outreach_logs, RLS, admin RPCs, admin_overview.
2. `20261210000000_attendance_push.sql`: app_settings, attendance (+ mark_attendance haversine), announcements,
   push_subscriptions, notification_queue (+ pg_net kick), admin_review, run_schedules (pg_cron every 5 min).
3. `20261211000000_super_admin.sql`: super_admin role, per-admin permissions (`profiles.permissions`), `has_perm()`,
   `is_admin()` = any staff (reads), `is_super_admin()`, audit_log (+ `_audit`, daily trim to 365 days),
   `super_set_permissions`, `_staff_with(perm)` for trainer pushes, `_due()` midnight-wrap fix.
   First run grants existing admins every permission (guarded by "column did not exist yet"); re-runs never do.

## Local test rig (cloud session)
- `dockerd &` then `npx supabase start -x studio,imgproxy,mailpit,realtime,logflare,vector,supavisor,postgres-meta`
  (local admin: admin@test.dev / password123). Apply migrations with
  `docker exec -i supabase_db_incubation-lms psql -U postgres -v ON_ERROR_STOP=1 < file.sql`.
- Push function locally: `npx supabase functions serve --no-verify-jwt --env-file <file with VAPID_PRIVATE_KEY>`,
  and set `app_settings.push_url = 'http://supabase_kong_incubation-lms:8000/functions/v1/push'`.
- `.env.local` points at the local stack. Tests live outside the repo (scratchpad): `t/rls.mjs`, `t/feat.mjs`
  (DB + push), `t/perm.mjs` (permissions), `e2e/feat.mjs`, `e2e/gate.mjs`, `e2e/perm.mjs`, `e2e/e2e.cjs` (full loop)
  (Playwright against `vite preview --port 4173`).
- Schedules depend on Pakistan time of day: to test them at any hour, temporarily redefine `public.pk_now()` to
  return a fixed evening time, clear `public.schedule_log`, run, then restore `pk_now()`.
- `t/feat.mjs` deliberately writes a wrong VAPID key into the function env file at the end; restore it before re-running.

## Conventions
- Roadmap content is static TS (`src/content`), task ids append-only.
- Egress rules: select only needed columns, long staleTime, no refetch on focus, cache patches after mutations.
- Students never see coordinates; location is never stored (only distance + accuracy).
- Component files stay under 200 lines: `npm run lint` (ESLint `max-lines`, Babel parser because typescript-eslint
  does not support TypeScript 7 yet; `tsc -b` does the type checking).
- Data layer is `src/lib/queries/` (one file per domain, barrel `index.ts`); import from `lib/queries`.
- Permissions: UI uses `useCan()` / `can(profile, perm)` from `src/lib/perms.ts`; the database is the real check.
  When adding a staff action: add a `has_perm('<perm>')` check in SQL, hide the control with `can('<perm>')`.
- Lists that grow forever are paged (`lib/queries/paged.ts`, keyset on created_at / at).

## Egress (measured, uncompressed JSON; 30 students + 2 trainers)
- Student app open ~20 KB (~36 KB with outreach), ~60–110 KB/day.
- Trainer dashboard open ~85 KB (overview 14 KB, queue ~5 KB, 30-day attendance lite ~63 KB); attendance month
  grid ~160 KB when opened; ~0.5 MB/day.
- Total ~3–4.5 MB/day, ~100–135 MB/month (2–3% of the free 5 GB).

## Batch 4 checklist (from Ameen, 2026-12-09). Push after each item; one migration per item when SQL is needed.
Rules: components < 200 lines, egress budget, every rule enforced in the database.
- [x] 1. Attendance rules (migration `20261212000000_attendance_rules.sql`, tests t/att.mjs + e2e/att.mjs): Mon–Thu, 15:00–21:00 PKT defaults; after 15:20 = `late` (present/late/absent/leave);
        4+ lates in a calendar month = "Late comer" badge visible to everyone (resets monthly); reminders 15:00 + 15:10
        on class days to unmarked students (skip approved leave); admin sets any day present/late/absent/leave + note.
        Leave requests: student submits date(s) + reason → push + in-app to admins of that batch; approve/reject
        notifies the student; approved leave counts as leave.
- [x] 2. cursor-pointer (global rules in src/index.css; read-only calendar days and task status icons use cursor-default) on every clickable element; not-allowed when disabled.
- [x] 3. Batch-scoped admins (migration `20261213000000_batch_scope.sql`, tests t/scope.mjs + e2e/scope.mjs): Boys / Girls / both,
        enforced in RLS + every RPC (queue, attendance, leave, reports, announcements, people). Super admin sees all.
- [x] 4. Student photos (migration `20261214000000_avatars.sql`, tests t/avatar.mjs + e2e/avatar.mjs): Storage bucket `avatars` + RLS; client crop square, 256px WebP (~30 KB), max 2 MB input,
        version-based cache busting; delete the object when a student is deleted (Storage API, not SQL).
- [x] 5. Performance + security pass (migration `20261215000000_hardening.sql`, docs/SECURITY.md, tests t/hard.mjs + e2e/csp_mfa.mjs): EXPLAIN ANALYZE hot queries, indexes; re-audit RLS + SECURITY DEFINER
        (search_path, perm + batch checks), revoke grants, rate-limit sensitive RPCs, strict CSP + headers,
        dashboard toggles (leaked-password protection, MFA for admins), Security Advisor clean.
- [x] 6. AI review with Groq (migration `20261216000000_ai_review.sql`, function `supabase/functions/ai-review`, tests t/ai_unit.mjs + t/ai.mjs + e2e/ai.mjs): Edge Function `ai-review`, secret GROQ_API_KEY; per-task mode auto/assist/manual
        (written = auto when confident, link = assist); GitHub README via public API; prompt-injection guard,
        strict JSON, confidence threshold → assist; log decisions to audit; queue for rate limits.
- [x] 7. Reports (migration `20261217000000_reports.sql`, tests t/report.mjs + e2e/report.mjs): per-student + all-students summary (batch/field/month filters), print / PDF / CSV, batch-scoped.
- [x] 1b. (migration `20261218000000_batch_schedules.sql`, tests t/sched.mjs + e2e/sched.mjs) CHANGE to item 1 (from Ameen, 2026-12-10): timings PER BATCH. Boys 15:00–21:00, late after 15:20, reminders
        15:00 + 15:10; Girls 09:00–15:00, late after 09:20, reminders 09:00 + 09:10; both Mon–Thu, PKT. Stored per batch
        in settings (super admin / admins with settings permission, each only for their own batch), used by the server
        check, reminders, auto-absent, late badge, reports. Location stays shared.
- [x] 11. (migration `20261219000000_placement.sql`, tests t/place.mjs + e2e/place.mjs) Set a student's current level (placement): admin moves a student to level N from the student page; levels
        1..N-1 tasks become approved with source 'placement' (no fake review, no AI, one push "moved you to Level N"),
        XP counts. Confirm dialog with task/XP change. Moving back un-completes placement tasks above N, keeps real
        submissions unless "also reset submitted work". Optional per-task tick/untick in earlier levels. DB: new
        permission 'progress.adjust' (super always), batch scope, audit log, reports show "placed at Level N by X on
        date". Streaks + attendance unaffected.
- [x] 8. Roadmap redesign (student + admin), no migration. Patterns used: Duolingo (one path, one highlighted
  "start" node, the rest small), Khan Academy (per-task mastery squares per unit), Coursera ("resume" card that
  opens the exact item, time per module), Brilliant (short steps, always one clear next action). Built:
  `lib/nextStep.ts` (fix sent-back work first, else first open task of the current level, else "waiting for
  review"), `components/roadmap/NextStepCard` (right under the hero, first phone screen: task, Task n of m, XP,
  Start/Continue to `/app/level/<slug>#task-<id>`, "N tasks left to unlock Level X"), `CurrentLevelCard`
  (progress ring + TaskStrip + "Next up"), `LevelRow` (one-line done/locked levels, first locked one dashed with
  "opens after Level N", 📍 on placement levels), finished levels fold to "✓ N more levels completed" when >2.
  `useScrollToTask` scrolls to and flashes the task. Needs-changes box merged into NextStepCard. Admin student
  page uses the same path ("Current level"). Test: e2e/road.mjs; e2e.cjs updated for the new buttons.
- [x] 9. AI student watch (migration `20261220000000_student_watch.sql`, re-deploy `ai-review`; tests t/watch.mjs +
  e2e/watch.mjs). `_watch_all()` computes signals for all active students in one query (~5 ms): idle days (placement
  rows excluded), absent run (consecutive absents, a present/late/leave breaks it), lates in 14 d, sent-back tasks in
  14 d (new `review_events` log, trigger on task_progress), outreach this week < half of last week (last week ≥ 20).
  Thresholds + time in app_settings (watch_*; Settings → Student watch). `watch_tick()` (own cron, every 5 min): daily
  at watch_time builds one `watch_reports` row per staff member with review or attendance permission (batch scope via
  `_scope_ok`), AI on → queued for the ai-review function (`watch_claim`/`watch_finish`, S-labels only, names put back
  in SQL), AI off/failed 3× → plain summary. Push type `watch` (can be switched off). Hourly "when it matters":
  absent run ≥ threshold or idle ≥ 2× threshold → immediate push to staff in scope, once a week per student+reason
  (`watch_alerts`). Dashboard `WatchCard` via `my_watch()`; "Check now" = `watch_refresh()` (6/h, no push).
- [x] 10. Region move prep (migration `20261221000000_region_ready.sql`, test t/region.mjs). push_url had a Tokyo
  default in the init migration → now nullable, no default (init edited too, for fresh projects). `set_project_url`
  (settings perm, MFA, only https://<20 chars>.supabase.co, audited) + Settings card "Use this project" shown when
  push_url ≠ VITE_SUPABASE_URL (hidden for local dev URLs). .env.example generic. docs/MIGRATE_REGION.md:
  migrations → functions/secrets → freeze cron → pg_dump auth.users/identities/mfa_factors + public (minus
  rate_limits/schedule_log/notification_queue) → truncate app_settings+batch_schedules → psql single transaction with
  session_replication_role=replica → Vercel env → auth dashboard → "Use this project". Rehearsed locally with
  `supabase db reset`: counts equal, old passwords work, rls/watch/place/e2e suites pass on the restored data.
  Photos are not moved (avatar_version reset).
- [ ] 12. Theme redesign "Ajrak" + Light/Dark/System (with item 8 restyled). Indigo primary, madder accent, ivory/
  charcoal light, warm near-black dark; Fraunces / Geist / Geist Mono self-hosted; Ajrak pattern only in sidebar header,
  empty states, celebration, login panel; no gradients/glow/emoji-icons; toggle in sidebar/header + Settings → Appearance;
  no-flash inline script (sha256 in CSP, checked by `scripts/check-csp.mjs` on every build); print stays light.
- [x] 13. (test e2e/titles.mjs) Dynamic browser titles: `src/lib/useTitle.ts`; `Page - First name | Incubation LMS` on every route; login `Sign in | Incubation LMS`;
  staff get `(N) ` prefix for pending reviews. One `useTitle` hook, no extra requests.
- [x] 14. Speed (tests: e2e/titles, themecheck, hydr, snapcheck; Lighthouse runner in the session scratchpad).
  Initial download (JS + CSS, brotli) 227 KB → 171 KB: motion's engine is lazy (`LazyMotion` + `m.*`, CSS for
  progress rings/bars/count-up, no fade-in on above-the-fold content); slim Supabase client (`auth-js` + `postgrest-js`,
  `storage-js` loaded only for photos, no realtime); route chunks in `src/routes.ts` (current page preloaded at boot,
  menu pages prefetched on idle/hover); returning users: cached own profile (`lib/bootCache.ts`), roadmap content,
  app_config and progress requested at boot in parallel; fonts: Latin + Latin-ext faces only, Fraunces + Geist
  preloaded; `preconnect` to Supabase (build-time, from VITE_SUPABASE_URL); app JS fetched at low priority so CSS
  and fonts come first. Sign-in page prerendered into index.html at build (`scripts/prerender.mjs`, hydrated in
  place). Students: last screen of /app and the last level kept on the device (`lib/snapshot.ts`) and painted by an
  inline script before the JS arrives (second CSP hash), cleared on sign-out. Install/notification banner floats
  (no layout shift); home roadmap list renders as a transition (no long task).
  Lighthouse mobile (simulated slow 4G, 4× CPU, cold cache), before → after: sign-in 87 → 96–100 (LCP 3.2 s → 1.7 s),
  student home 73 → 77–81, level 79 → 85–92; CLS 0.10 → 0 everywhere. Observed (unthrottled trace): first paint
  0.1–0.2 s, LCP 0.1–0.6 s. Home/level stay under 95 in the simulation because Lighthouse charges the ~160 KB of
  app JS (react-dom ≈ 78 KB) to first paint; reaching 95 there needs a smaller UI runtime (e.g. Preact) — not done.
- [x] 15. (migration `20261222000000_client_errors.sql`, test e2e/errs.mjs) Helpful errors: friendly mapped messages (window closed, rate limit, permission…), route error boundaries
  (Try again / Go home), offline banner + auto-retry + queued safe actions, read-only retries with backoff, expired
  session → login → back to same page, inline validation, friendly 404, keep input on failure, rate-limited
  `client_errors` table (user id + route + message) shown to super admin in Audit log; E2E for the bad paths.
  Done: `src/lib/errors.ts` (`explain()` → kind + plain message; database `raise exception` texts are shown as written,
  raw Postgres/JS text never; `HumanError` for client messages), QueryCache/MutationCache handlers (session ended →
  local sign-out, unexpected → report), reads retry ×3 with 1/2/4 s backoff only when a retry can help, writes never
  auto-retry except task ticks (idempotent; queued offline and sent when back). postgrest-js' own retries turned off
  (they multiplied requests inside each Query retry). `lib/online.ts`: a fetch that fails without a response also
  means offline; ~100-byte health check (5→30 s) until the server answers. `ErrorBoundary` per route + one at the
  top, `NotFound` (404, also unknown level), `Form`/`Err` inline validation (Login, leave, add/edit person, reset
  password, task proof), server errors shown under the form with the input kept. Sign-in page says "Your session
  ended" and stays on the same address, so signing in returns to the page. Initial JS 170.6 → 174.9 KB brotli.
- [x] 16. (migration `20261223000000_student_timings.sql`, test e2e/timing.mjs) Custom timings per student: personal schedule (per class weekday: arrival, late-after, leave; optional date
  range; reason) set on the student page (perm attendance, batch scope), overriding batch timing for the server
  check, late status, reminders (at the student's arrival time), auto-absent, late comers and reports; outside the
  range the batch timing applies. "Custom timing" badge on student page, attendance list, reports. Audited.
  Done: `_timing(student, day)` decides a day's times (class days always from the batch; with a personal row:
  opens at the earlier of batch start / arrival, late after the personal time, closes at the batch close; reminders
  at arrival and arrival + the batch's reminder gap). `mark_attendance`, `run_schedules` (batch reminders/close skip
  custom students; per-student reminders + close, each claimed once a day) and `app_config` (student's times today
  + `my_timing`) use it. Late comers, reports and the watch count stored statuses, so they follow. Statuses already
  stored are not recalculated when a timing changes. Late-after must be before the batch closes. Leave time is
  informational; a cheap optional "Leaving now" check-out (one nullable `left_at` on attendance + one RPC + one
  button) is possible later if Ameen wants it.
  Leave time informational (optional "Leaving now" check-out only if cheap and clean).
- [x] 17. (migration `20261225000000_certificates.sql`, test e2e/cert.mjs) Certificates: student page (locked preview
  with progress until every level is complete; placement counts), auto-issue on the last tick (setting), staff page
  (ready / issued / in progress; issue with optional start date, re-issue keeps the ID and refreshes name and
  signatories, revoke with reason), new `certificates` permission with batch scope, settings card (super admin: org
  name + line, logo, head signatory and Boys / Girls trainer with title and optional signature image in Storage),
  public `/verify/<id>` (name, field, dates, Valid / Revoked; rate-limited), push on issue / update / revoke, audit.
  Done: drawn client-side through one layout (`src/certificate/layout.ts`) into a PDF (pdf-lib + fontkit: vector
  Ajrak border, real text, embedded subset Fraunces / Geist from @fontsource WOFF) and a canvas PNG (2105 px), A4
  landscape, ivory with indigo + madder. QR = verify URL (qrcode-generator, drawn as vector). Printed fields are
  frozen in the row (`stats`, `signers`, `org`); signature / logo files are versioned and never overwritten, so an
  old certificate keeps its signature. Completion is checked on the server against `task_catalog` (now with `xp`).
  Lazy: preview/PNG chunk 11 KB gzip; the PDF engine (505 KB gzip) loads only on "PDF". Initial JS 175.2 → 176.4 KB
  brotli (nav item, `/verify` route). LinkedIn: `linkedin.com/profile/add?startTask=CERTIFICATION_NAME&…` with
  name, organisation, issue month, certId and certUrl. Names print in Latin letters (accents folded); Urdu script
  would need an extra font.

- [x] 18. (migration `20261226000000_staff_announcements.sql`, tests t/ann.mjs + e2e/ann.mjs) Announcements to staff
  and to one person: audiences `staff`, `staff_batch` (boys|girls), `everyone`, `person` (profile id). Rules in the
  DB (`_ann_can_send` / `_ann_can_manage`, insert + delete policies): super admin anything; a trainer with
  `announcements` students in scope (as before), one student in scope, or a super admin. Recipients =
  `_ann_for(...)` (same function for inbox, push and reach); the sender never receives their own. A BEFORE INSERT
  trigger sets `audience_label` (e.g. "Trainers: Girls", the person's name) and `reach` (snapshot), checks the
  person exists, rate-limits 40/h. Push type `announcement` (staff open /admin; trainers got the toggle).
  `announcement_reads` + `my_announcements()` (inbox, 30 days, max 30, read state) + `mark_announcements_read()`
  (students: on view; trainers: Mark as read / all) + `announcement_read_counts(ids)` (one request per Sent page).
  Students can no longer read `reach` (column grants). Person picker uses the already-loaded overview (no extra
  request, initials only). Student home now uses the inbox RPC instead of localStorage "seen".

- [x] 19. (migration `20261227000000_usernames.sql` + Edge Function `login`, tests t/login.mjs + e2e/login.mjs)
  Sign in with username or email. `profiles.username` (not null, check `^[a-z0-9_][a-z0-9._]{1,28}[a-z0-9_]$`,
  no "..", unique index on lower()); backfilled from the email's local part, oldest account first (a BEFORE INSERT
  trigger does the same for profiles created any other way, e.g. SQL Editor or test fixtures). Email optional:
  `profiles.email` is null and auth.users gets `u-<id hex>@users.lms.brandwings.online` (`_placeholder_email`; id,
  not username, so renames never collide; domain reserved for real emails). `_create_auth_user` takes p_username
  (null = generated with `_username_free(_username_base(name))`: ayesha.khan, ayesha.khan2...).
  `admin_create_user(..., p_username)`, `username_check(username, name, user)` (staff; valid/available/suggestion),
  `admin_set_login(user, username, email)` (students: students.edit + scope; staff: super admin; switches the auth
  email to a real one or back to the placeholder; audit `user.login`). admin_overview returns username.
  Sign-in: no "@" -> POST functions/v1/login {username,password}. The function (service role) calls
  `login_lookup` (limits: 30 failures/IP, 8/username in 15 min, table `login_failures`, IP stored as SHA-256 prefix),
  then GoTrue password grant (X-Forwarded-For = client IP), `login_result`; returns only access/refresh tokens
  (client `auth.setSession`, MFA aal1 -> MfaChallenge as with email). Failures: 400 invalid_credentials, padded to
  >= 800 ms; 429 rate_limited. lookup/result: service_role only.

- [x] 20. (no SQL; test e2e/nav.mjs) Feature parity on phones and in the installed app. One nav list per role
  (App.tsx) feeds both the sidebar and `components/MobileNav.tsx`: up to 5 items are all tabs; more than 5 = first
  4 as tabs + "More" (bottom sheet with the rest, same permission filter, count badges; dot on More when an item
  inside has a count). `desktopOnly` is gone: nothing is sidebar-only any more. Order in the list = tab priority.
  Layout now has its own Suspense around the page, so a lazy page or modal loading no longer unmounts the shell
  (nav, open More sheet) via the root Suspense. Phone layouts: People (cards, Edit / Password / Delete as visible
  buttons, permission names shown instead of a tooltip) and Reports summary (labelled cards; table on md+ and
  print). Hover-only info made visible: tapping a day in the student's calendar shows its status, note and
  distance; timing badge (full) shows the reason; late badge shows the count when known; audit details wrap on
  phones; report day notes inline. People renders one layout by screen size (`lib/useMedia.ts`), not both with one hidden;
  Reports keeps both (table needed for print), table first in the page. Grid lists use grid-cols-[minmax(0,1fr)] + min-w-0 so long emails cannot widen
  the page (that made mobile browsers zoom out). e2e/nav.mjs: per role (student, super admin, trainer with most
  permissions, view-only trainer) reads the sidebar at 1280, then at 375 and 412 px, as a browser tab and as the
  installed app (display-mode standalone answered true), taps every destination (tab or More), checks it renders
  (heading + content), no sideways scroll (scrollWidth vs screen width), badges; sub-pages; modals at 360 px.
- [x] 21. (no SQL; test e2e/loading.mjs) Clear loading feedback. `components/Busy.tsx`: every slow action button
  (save / send / upload / issue / delete / sign in / verify …) shows a spinner + verb ("Saving…", "Sending…",
  "Uploading…"); both labels share one grid cell, so the button never changes size; the button gets aria-busy and the
  verb is announced once in a shared polite live region (#live-status). Buttons are disabled while busy; sign-in also
  has a ref guard, so a double click or Enter sends one request, and the form keeps what was typed on an error.
  `components/BrandLoader.tsx`: full-screen Ajrak mark with a gentle pulse, fades in after 150 ms (a fast start never
  flashes it), used while the session + profile load (app start and right after sign-in) and as "Signing out…"
  (blocks the screen until done, then the sign-in page with a "Signed out" toast). Before the JS arrives, a signed-in
  device sees the same mark (CSS on `[data-auth]`), not the prerendered sign-in form. `components/TopProgress.tsx`:
  2 px fixed bar at the top when a page change is still loading after 300 ms (lazy page code or a first data load;
  cached pages and background refreshes never show it), main gets aria-busy meanwhile; pages keep their skeletons.
  prefers-reduced-motion: no pulse, the bar is static. e2e/loading.mjs runs on a throttled network (CDP: 400 ms
  latency, ~1.5 Mbit/s) with held API calls: desktop dark + light, 375 px browser, 412 px installed app, reduced motion.
- [x] 22. (SQL 20261228000000_student_signup.sql + Edge Function `signup`, Verify JWT off; tests t/signup.mjs,
  e2e/signup.mjs) Student self sign-up with an on/off switch. `signup_settings` (one row, no direct access):
  open (default off), code_required (default on, random 6-char code without look-alikes, `code: 'new'` regenerates),
  approval (default on), tracks and batches offered; super admin only (`signup_settings_get/save`, audited
  `signup.settings`, code never logged). Public `signup_status()` = { open } or { open, code_required, tracks,
  batches }. The `signup` function: `check` (live username check + suggestion, needs the code) and `create`
  (`signup_create`: gate, rules, `_create_auth_user` from item 19 with the placeholder email when none, then signs
  the student in and returns only tokens). Upper + lower + digit is required for self sign-up passwords (staff-set
  passwords keep the item-15 rule: letter + digit). Limits in `signup_attempts` (hashed IP). Pending =
  `profiles.signup = 'pending'` + inactive: student functions refuse inactive accounts, and a restrictive policy
  "pending: nothing" on every RLS table + storage.objects allows only the own profile row (tables added later need
  the same policy). Pending students see `pages/student/Waiting.tsx` (polls every 15 s, can turn on notifications;
  `save_push_subscription` allows pending). Trainers with students.create in scope + super admin get a push (type
  `signup`, can be turned off in Settings → Notifications), the dashboard card, the People badge (also on the phone
  tab / More sheet) and People → Pending sign-ups: Approve, Fix and approve (name, username, field, batch in scope),
  Reject (deletes the account). `signup_decide` audits `signup.approve` / `signup.reject`; approved students get a
  push and the waiting screen opens the roadmap. Approved or approval-off accounts are `signup = 'self'`
  ("Self sign-up" tag in People). Edit person now has "Set new password" (existing reset flow, passwords.reset).
- [x] 23. (SQL 20261229000000_batch_separation.sql, no Edge Function redeploy; tests t/separation.mjs, t/signup.mjs,
  t/avatar.mjs, e2e/signup.mjs) Strict Boys / Girls separation.
  (a) Sign-up: one join code per batch (`boys_code` / `girls_code`, each with `boys_open` / `girls_open`, must differ;
  `'new'` regenerates one). `_signup_gate(code)` returns the batch the code opens; `signup_create` sets the batch
  from it and ignores any batch the client sends (the deployed function still passes `p_batch`, unused).
  `code_required`, `code` and `batches` are gone (the old code became the Boys code). No batch picker on the form.
  `signup_status` = { open } or { open, tracks }; open only while sign-up is on and at least one code is on.
  Approval stays per batch; moving a sign-up to the other batch needs scope for both (`_assert_batch_in_scope`).
  (b) Staff: `_visible_staff_ids()` = everyone for the super admin; otherwise self + super admins + trainers whose
  batches overlap mine (no batches = both). Policy "profiles: read own or admin" now = own row, visible staff, or my
  students; `admin_overview` returns the same set (People, pickers, certificates, reviews all read from these).
  `report_student` shows "A trainer" for a reviewer / placer the caller cannot see (only after a batch move).
  (c) Photos: storage policy "avatars: own or visible read" via `_can_see_avatar(name)` (own, super admin, visible
  staff, my students). Students see only their own photo; the app shows no classmates' photos.
  Audit (student-facing): late comers = names of the own batch only (staff: students in scope); announcements =
  `_ann_for` per batch / track / person, senders are always staff in scope or the super admin; no leaderboard or
  badges across students exist; `verify_certificate` returns status, id, name, field, org and dates only;
  AI watch (`my_watch`) is staff only and scoped; notification texts (schedules, summaries, sign-up pushes) go only
  to staff with `_scope_ok` for that batch; audit log and app errors are super admin only; `cert_list` is students
  in scope only; `username_check` tells only whether a username is free. `placements.placed_by_name` stays readable
  to the student and staff in scope (it names the trainer who placed them, who had scope at the time).
- [x] 24. (SQL 20261230000000_ai_full_auto.sql + redeploy Edge Function `ai-review`; tests t/ai_auto.mjs (unit),
  t/ai_full.mjs (database + function), e2e/chips.mjs) Fully automatic AI review + phone layout of cards.
  `app_settings.ai_full_auto` (default off; trigger `app_settings_full_auto`: super admin only, audit `ai.full_auto`).
  `_ai_mode`: explicit "manual" wins; with full auto every link/text task is "auto" (an explicit "assist" too).
  `ai_claim` returns `full_auto`; the function then runs `reviewFullAuto`: injection in the answer → changes without
  asking the model; non-GitHub links → `fetchPage` (SSRF rules in SECURITY.md; login walls such as Google sign-in,
  LinkedIn 999, "Sign in" titles and JS-only pages count as not reachable) → changes "make the link public" with flag
  `page not reachable`; private/missing GitHub repo likewise; injection in the page or flagged by the model →
  changes with neutral feedback, flag `possible prompt injection`; otherwise the model decides, below the threshold
  flagged `low confidence` but still applied. Jobs queued while full auto was off stay suggestions.
  `ai_checks()` (has_perm review, students in scope): auto-applied decisions with those flags (or `cannot see the
  content`) from the last 60 days that no trainer has re-reviewed or marked checked; `ai_mark_checked(id)`
  (columns `checked_by` / `checked_at`, audit `ai.checked`). UI: AI card switch (super admin; others see On/Off),
  Review tabs Waiting / Check AI decisions (count badge, `?view=checks`, batch filter applies), cards with
  Keep AI decision / Approve or Request changes instead (feedback required to send back).
  Phone layout: `.chip` is one line (nowrap, max-w-full, ellipsis); Attendance rows are name + wrapping chip row,
  then status chip + Change on their own line under 640 px; People / Review tabs use short labels on phones.
  e2e/chips.mjs checks Dashboard, Attendance, People, Pending sign-ups, Review, Check AI decisions and Reports at
  360/375/412 px, light and dark: no overlapping chips/buttons/links, chips on one line, nothing outside its card,
  no sideways scroll (it fails on the old Attendance row).
- [x] 24b. (Edge Function `ai-review` only, redeploy; test t/ai_gh.mjs) The AI reads the code of GitHub links.
  `parseGithubLink`: profile, repo, repo.git, /tree/<ref>/<dir>, /blob/<ref>/<file>, raw.githubusercontent.com
  (also refs/heads), <user>.github.io (+ /<repo>; live page opened too and mapped to the repo). `readGithub`: repo
  info, recursive tree of the branch, `pickFiles` (index.html, other HTML, CSS, JS/TS, package.json, other code;
  skips node_modules, dist, build, minified, lock files, binaries; max 6 files / 60 KB, 20 KB per file, cut marked)
  read through raw URLs, plus the README. Empty repo, missing/private repo, profile link and missing file are said
  precisely; with fully automatic they get "request changes" with a matching message (flag `empty repository` or
  `page not reachable`). API rate limit / outage: likely files + README via raw (and the live Pages page); if
  nothing can be read the job is retried instead of decided. Optional secret `GITHUB_TOKEN` (read-only, public
  repos) raises the API limit from 60 to 5000 calls an hour. Prompt: judge the code; no penalty for a missing README.

### Notes per item
- 1: `late` status; `app_settings.att_late_after`; reminders at start and start+10 (slots `attendance`, `attendance2`);
  auto-`absent` rows at closing (slot `close`); `late_comers(month)` RPC (students: own batch; staff: `_staff_can_see`);
  `leave_requests` + `request_leave` / `cancel_leave` / `decide_leave` (approve writes `leave` rows on class days).
  `_staff_can_see(student)` and `_staff_for(perm, student)` are the hooks item 3 must redefine for batch scope.
  e2e tests that mark attendance need `page.clock.setFixedTime` because the client also checks the time window.
- 3: `profiles.batches text[]` (trainers; default both). Helpers: `_scope_ok(staff, student)`, `_my_batches()`,
  `_my_full_scope()`, `_my_student_ids()` (array, used in RLS as `= any ((select ...)::uuid[])` so it runs once per
  query). Students with no batch are visible only to trainers covering both. Single-batch trainers may only post
  `batch` announcements for their batch. `super_set_batches(user, batches)`; `admin_create_user` gained `p_batches`;
  `admin_overview` returns `batches`. Digests/summaries in `run_schedules` are per trainer, scoped.
  **New reports (item 7) and any new RPC must call `_staff_can_see` / use `_my_student_ids()`.**
  Frontend: `useCan().batches`, `useBatchFilter()` (src/components/BatchFilter.tsx), RoleFields `batchOptions`/`batches`.
  Also fixed: deleting a trainer who had reviewed work failed (FK set-null hit task_progress_guard).
- 4: private bucket `avatars` (100 KB max, webp/jpeg), object name = user id. Storage RLS: signed-in read;
  write/delete via `_can_edit_avatar(name)` (self if active; super; trainers with students.edit/delete in scope).
  `set_avatar(user, present)` bumps `profiles.avatar_version` (checks the object exists; audits staff changes).
  Client: src/lib/avatar.ts (crop → 256 px WebP, JPEG fallback, ≤40 KB; Cache API `avatars-v1` keyed by id+version,
  so each version downloads once per device), AvatarEditor modal, `<Avatar id v>`. Delete flow removes the object
  through the Storage API before `admin_delete_user`. CSP (item 5) must allow `img-src blob:`.
  Local rig: storage-api must NOT be excluded from `supabase start` any more.
- 5: EXPLAIN ANALYZE with 300 students × 90 days: every list query is index-backed, 1–15 ms; `late_comers` for
  staff 49 → 7 ms (scope array once per call). Added FK indexes + `attendance_late_idx`. Revoked trigger/helper
  functions from the API and TRUNCATE/TRIGGER/REFERENCES from anon/authenticated (+ default privileges).
  `_rate_limit(action, max, window)` (table `rate_limits`) injected into 15 RPCs; `_assert_password_ok` for
  trainer-set passwords (tests now use `Stud3nt-pass` / `Tra1ner-pass`). MFA: `_aal_ok()` inside `is_admin`,
  `is_super_admin`, `has_perm`, `_my_batches`, `_my_student_ids`, `_staff_can_see` (staff with a verified TOTP
  factor have no staff rights at aal1). UI: pages/MfaChallenge.tsx gate in App, components/TwoStepCard.tsx in
  Settings (staff). CSP + security headers in netlify.toml (tested with scratchpad/cspserve.cjs on :4175).
  Local config.jsonc has TOTP enabled. After a local `supabase stop/start`, re-run
  `create extension if not exists pg_net with schema extensions` (the restore drops it).
  **New RPCs (items 6–9) must call `_rate_limit` where they notify or call Groq.**
- 6: job queue `ai_reviews` (queued/running/done/failed/skipped; applied auto/trainer/overridden). Trigger
  `ai_on_progress` enqueues text/link submissions when `app_settings.ai_enabled` and the task's mode is not manual
  (`_ai_mode`: written → auto, link → assist; overrides in `ai_task_modes`, `set_ai_mode`). Task texts live in
  `task_catalog`, synced from the client (`src/lib/aiCatalog.ts`, SHA-256 hash, `sync_task_catalog`) when AI is
  turned on or the roadmap content changes. `_kick_ai` pg_net-calls the function (`_fn_url('ai-review')`, derived
  from `push_url`), plus cron `incubation-lms-ai` every 5 min (`ai_tick`) as the backstop. The function uses
  `ai_claim` / `ai_finish` (service_role only), drains for ≤40 s and stops on a 429 (job requeued with
  `retry_after`; failed after 3 attempts). Guard: submission is quoted data, injection patterns flagged, Groq
  `response_format: json_object`, strict parse, confidence < `ai_threshold` / cannot see the site / injection →
  assist. GitHub links read repo info + README + top-level files via the public API; other sites → assist.
  Auto results set feedback `🤖 …`, `reviewed_by` null; every decision goes to audit_log as `ai.approve` /
  `ai.changes` / `ai.suggest` with reasoning. task_progress_guard lets service_role through.
  Default model `openai/gpt-oss-120b` (Groq retired llama-3.3-70b-versatile on 16 Aug 2026).
  Local: mock Groq on :9921 and GitHub on :9922 (GROQ_BASE_URL / GITHUB_API_URL in scratchpad/pushtest/fn.env).
- 7: `report_summary(from, to)` returns only period numbers per student in scope (≈50 bytes each); profile,
  level, progress % and XP come from the cached `admin_overview` (`done_ids` + `computeTrack`), so nothing is sent
  twice. `report_student(id, from, to)` returns one JSON (attendance counts + late/absent/leave days, leave requests,
  reviews with reviewer name, outreach sums, AI notes). Attendance counting lives in `_att_stats` and matches
  `attendanceStats` in src/lib/attendance.ts (missed class days = absent; today stays open). Both RPCs: `is_admin`
  + `_my_student_ids` / `_staff_can_see`, max 366 days, rate-limited 300/h. 421 students: month 54 ms, year 175 ms.
  UI: /admin/reports (?m=YYYY-MM), /admin/reports/:id, "Report" button on the student page. PDF = Print → Save as
  PDF (print CSS in index.css: `.report` goes black-on-white, `.no-print` and the app chrome hide; summary prints
  landscape). CSV via src/lib/csv.ts (BOM, formula-injection guard), also used by the attendance month export.
- 1b: table `batch_schedules` (boys/girls rows: att_days, att_start, att_end, att_late_after, remind_1, remind_2).
  RLS: read for signed-in; update only `has_perm('settings')` and batch in `_my_batches()` (column grants). Audit
  `settings.schedule`. Used by mark_attendance, run_schedules (reminders `attendance:<batch>` /
  `attendance2:<batch>` slots in [remind, remind+10 min); auto-absent `close:<batch>`; summary `summary:<batch>`
  at end+15 min, titled "Boys today: …"), decide_leave, `_att_stats`. Students without a batch: no window, no
  reminders, no auto-absent. app_config: students get their batch at the top level (+ `schedules`); staff get
  `schedules` for their batches. Client: `schedFor(cfg, batch)` in lib/attendance.ts for every per-student
  calculation; `schedulesText(cfg)` for headers. app_settings.att_start/end/late_after/days are unused now.
  Tests that change times must update `batch_schedules` and restore with scratchpad/sched_reset.sql.
- 11: `task_progress.source` ('placement' or null), table `placements` (history, staff in scope + own student
  read), permission `progress.adjust`. `admin_set_level(student, level, skip[], reset)` works from task_catalog
  (client syncs it first), sets `app.placement` for the transaction: task_progress_guard lets it through only if
  has_perm('progress.adjust') + scope again; ai_on_progress skips it. Moving back: placement marks from N up (and
  on skipped tasks) are deleted, or put back to 'submitted' if they covered real proof; reset deletes own work
  from N up. One push ('level' type), audit `progress.place`. Placement rows are excluded from streaks (server
  + StudentHome), admin_overview last_activity, "stuck" and report "tasks done"; reports show the latest
  placement (summary 📍, student report note, levels "📍 n placed", CSV). Any real review clears `source`.
  Client preview: src/lib/placement.ts (same rules as SQL), UI components/placement/.
  Tests: t/place.mjs restores the catalog from scratchpad/catalog.json (t/ai.mjs replaces it with fixtures).
- 25 (time out): attendance gets left_at, out_source (gps|manual|none; 'none' = stamped at closing, iff left_at is
  null), out_distance_m, out_accuracy_m, out_note, out_by, left_early. `_end_time(student, day)` = personal leave_at
  or batch att_end; closing = day + end + 30 min (timestamp arithmetic, safe past midnight). `time_out()` checks
  mark-in, status, once, closing, accuracy, radius in that order. `admin_set_time_out(student, day, time|null, note)`
  needs has_perm('attendance') + _staff_can_see, refuses future / before GPS mark-in; audit `attendance.time_out`.
  `admin_set_attendance` drops the out fields when a day becomes absent/leave. `time_out_tick()` (cron 5 min):
  reminder in [end-15, end+15) once via _claim_slot('timeout:'||id, day), stamp 'none' at closing (today and
  yesterday). `early_leavers(month)` mirrors late_comers. report_summary + att_minutes/early_leaves/no_time_out,
  report_student + `times`. Hours count only from a GPS mark-in. Client: queries fall back without the new
  columns on 42703; TimeOutPart (TodayButton.tsx), TimeOutEditor, EarlyBadge, inOut/timesText/outStats in
  lib/attendance.ts. Tests: t/timeout.mjs (DB, 37 checks), e2e/timeout.mjs (phones 360/375/412).
- 26 (AI review fixes): ai-review keeps each Groq call ≤ BUDGET_TOKENS 7000 (estTokens = JSON chars / 3, +
  ANSWER_TOKENS 1200); GitHub evidence is 3 files / 9 KB / README 2.5 KB / 60 paths. fitMessages picks the largest
  shrinkEvidence level that fits; askGroq retries on tooLarge (413, or 429 with Requested > Limit) straight at
  level 2 (README + file list), then 3. settle(): changes because of partial evidence, cannot_judge or a request for
  media (ASKS_FOR_MEDIA) → approve + flag 'not AI-checked' + FEEDBACK_NOT_CHECKED. fetchPage marks `broken` (404/410,
  401, plain 403, sign-in, bad/internal address, no DNS) vs unreadable (SPA, file, 5xx, Cloudflare 403, 999, slow);
  only broken gets changes (brokenFeedback: n8n / Google / generic; GitHub 404 → FEEDBACK_GITHUB_PRIVATE). n8n.cloud
  editor links are never fetched; Google Docs/Sheets/Slides are read through /export; l.instagram.com and
  google.com/url links are unwrapped. task_progress.proof_note (≤ 400) goes to the AI via ai_claim ('note' →
  SUBMISSION.student_note) and to trainers (queue, ai_checks.proof_note). Tests: t/ai_fix.mjs, e2e/ai_fix.mjs.
- 27 (live fixes, 20270102000000_live_fixes.sql): accuracy cap is public._att_accuracy_max(radius) =
  greatest(radius, 100), in mark_attendance and time_out (distance ≤ radius unchanged); AttendanceSetup shows the cap
  and a warning under 100 m (data-testid radius-warning). Stale chunks: every page goes through lazyPage()
  (lib/chunks.ts) — a failed or empty import clears Cache Storage, asks the SW to update and reloads once (guard:
  sessionStorage chunk-recovered-at, 60 s); main.tsx no longer cancels vite:preloadError (cancelling it made the
  import resolve to undefined → "reading 'default'"). The SW is registered with updateViaCache 'none' and checked on
  return to the tab (≥ 1 min apart) and every 30 min. First load: boot_data(p_month, p_touch) (SECURITY INVOKER, each
  part in its own exception block) feeds the first fetch of config, announcements, late/early, progress, outreach,
  overview, watch, signups, queue and staff leave via fromBoot() (lib/queries/boot.ts, once per part, ≤ 30 s, same
  uid); skipped while an MFA code is owed. The result is saved (boot-cache:v1, ≤ 400 KB, cleared on sign-out) and
  seeded as stale data on the next start. Measured locally: admin reload 10 → 2 requests, student 7 → 2.
  Tests: t/live27.mjs (31 checks), e2e/live27.mjs (12).
- 27b (stale code on one phone): every dynamic import of a page, roadmap or the animation code goes through
  loadModule() (lib/chunks.ts): an empty module counts as a failure; 3 tries, and before the last one the failing
  file is deleted from every cache (assets-v1 included), fetched with cache 'reload' and, for .js, imported from
  `?retry=<time>` (past a failure the browser remembers). Still failing: logged to client_errors as
  "Load failed (<what>): <file> | <message> | sw:yes/no | <userAgent>", all caches deleted, the service worker
  unregistered, one reload (guard: chunk-recovered-at, 60 s), then the "A new version is ready" screen. main.tsx's
  vite:preloadError handler only logs ("Load failed (preload)") and never cancels, except a stylesheet on the last
  try (missingCssAllowed). loadTrack drops a failed promise from its Map. Tests: e2e/load27.mjs (8 checks).
