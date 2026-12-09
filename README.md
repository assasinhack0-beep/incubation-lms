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
- **Student:** sees only their own roadmap, progress, XP, rank, streak and outreach tracker.
- **Trainer (admin):** dashboard of all students (sorted by who needs attention), review queue, any student's roadmap
  and outreach, add/edit/pause/delete users, set or reset passwords, browse all roadmaps.

Access rules are enforced **in the database** (Row Level Security + checks inside each function), not just in the UI.
Students can never approve their own work, read other students' data, or change their own role or field.

### Progress & gamification
- Tasks are either self-checked (reading/practice) or need **proof** (a link or a written answer) that a trainer approves.
- A level unlocks only when every task in the previous level is done/approved.
- XP per task, ranks (Rookie → Explorer → Builder → Pro → Job-Ready → Legend), day streaks, a level-complete
  celebration, and confetti when you hit 100 outreach touches.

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

### 2. Frontend (Netlify)
1. In Netlify: **Add new site → Import an existing project → GitHub** → pick this repo.
   `netlify.toml` already sets the build command (`npm run build`), publish folder (`dist`), Node 22,
   SPA routing, long-term caching of assets and security headers, so keep the defaults.
2. Under **Site configuration → Environment variables** add:
   - `VITE_SUPABASE_URL`: `https://vfjzygwfhyqtwcneifhu.supabase.co`
   - `VITE_SUPABASE_ANON_KEY`: the **anon / publishable** key (never the service_role / secret key)
3. Deploy. Vite reads these at build time, so if you add or change them later, trigger a new deploy
   (Deploys → Trigger deploy → Deploy site).

(`vercel.json` is kept so the app can also be deployed on Vercel with the same settings.)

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
  JS chunks from the hosting CDN (Netlify) with `Cache-Control: immutable`. A student downloads only their own track, once.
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

Rough numbers: a student session is ~5–20 KB of database egress; the trainer dashboard for 30 students is ~60 KB.
At 30 users × several sessions a day you stay in the low hundreds of MB a month.

> Note: Supabase pauses free projects after 7 days with no activity. During holidays, log in once a week or upgrade to Pro.

---

## Editing the roadmaps

Roadmaps are TypeScript files in [`src/content/tracks/`](src/content/tracks). Career levels shared by every field
(LinkedIn, interviews, job hunt, outreach) are generated in [`src/content/shared.ts`](src/content/shared.ts) with
field-specific details.

**Rule:** task IDs are based on position (`web.react.3`). To keep students' progress, only **add** tasks at the
end of a level and only add new levels at the end, or add `retired: true` to a task instead of deleting it.
Push to GitHub and Netlify redeploys automatically.

## Project structure
```
src/
  content/          roadmap data (types, shared career levels, 8 tracks)
  lib/              supabase client, queries (cache rules), progress maths
  auth/             session + profile
  components/       layout, roadmap path, level/task cards, outreach panel, celebrations
  pages/student/    home, level, outreach, settings
  pages/admin/      dashboard, review queue, student detail, people, roadmaps
supabase/migrations the complete backend in one SQL file
```
