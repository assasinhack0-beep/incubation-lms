# Working notes (for whoever continues this project)

## Live setup
- Netlify: https://incubation-lms.netlify.app (auto-deploys `main`).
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
- `dockerd &` then `npx supabase start -x studio,imgproxy,mailpit,realtime,storage-api,logflare,vector,supavisor,postgres-meta`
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
