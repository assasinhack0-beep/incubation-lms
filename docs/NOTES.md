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
3. `20261211000000_super_admin.sql`: super_admin role, per-admin permissions, has_perm(), audit_log.

## Local test rig (cloud session)
- `dockerd &` then `npx supabase start -x studio,imgproxy,mailpit,realtime,storage-api,logflare,vector,supavisor,postgres-meta`
  (local admin: admin@test.dev / password123). Apply migrations with
  `docker exec -i supabase_db_incubation-lms psql -U postgres -v ON_ERROR_STOP=1 < file.sql`.
- Push function locally: `npx supabase functions serve --no-verify-jwt --env-file <file with VAPID_PRIVATE_KEY>`,
  and set `app_settings.push_url = 'http://supabase_kong_incubation-lms:8000/functions/v1/push'`.
- `.env.local` points at the local stack. Tests live outside the repo (scratchpad): `t/rls.mjs`, `t/feat.mjs`
  (DB + push), `e2e/feat.mjs`, `e2e/gate.mjs` (Playwright against `vite preview --port 4173`).

## Conventions
- Roadmap content is static TS (`src/content`), task ids append-only.
- Egress rules: select only needed columns, long staleTime, no refetch on focus, cache patches after mutations.
- Students never see coordinates; location is never stored (only distance + accuracy).
- Component files stay under 200 lines (ESLint `max-lines`).
