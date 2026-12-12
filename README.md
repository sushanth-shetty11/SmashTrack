# SmashTrack

Mobile-first badminton session & ledger tracker built with Next.js, TypeScript, Tailwind CSS, Zod, and Supabase (Auth + PostgreSQL).

## Session Flow

Create a booking, select and confirm attendees, review fair team suggestions based on match participation (or edit/shuffle teams manually), confirm player pairings and match bet amounts, record winners using real player team names, view live player participation counts, and end the session to view Session MVP standings, individual betting balances, and separate court reimbursements. Every session includes an 8-character read-only summary code shareable from the sign-in screen.

## Run Locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

- **Without Supabase env vars (`.env.local` absent):** runs in **Local development mode** using schema-validated browser `localStorage`.
- **With Supabase env vars configured:** connects to **Supabase Auth + PostgreSQL**, automatically provisioning a workspace on first sign-in and syncing players, sessions, matches, court reimbursements, and betting settlements across devices.

## Checks

```bash
npm test
npx tsc --noEmit
npm run lint
npm run build
```

Unit tests cover exact paise court splits, participation counts, fair team suggestions, person-to-person betting directions, minimum-transfer settlements, session MVP scoring, and player statistics.

## Supabase Backend & Database Setup

Database migrations live in `supabase/migrations/`:
1. `202612060001_initial_schema.sql` — tables, RLS policies, triggers, and `save_match_result` RPC.
2. `202612090001_group_onboarding_and_rpcs.sql` — workspace management and `delete_match_record`.
3. `202612090002_fix_court_share_update_trigger.sql` — allows recalculating court shares on active sessions.
4. `202612090003_fix_session_delete_trigger.sql` — handles cascade deletes for eligible sessions cleanly.
5. `202612110001_auto_workspace_and_summary_code.sql` — `ensure_user_workspace` auto-onboarding and public `get_session_summary_by_code` RPC.
6. `202612120001_remove_skill_ratings.sql` — removes obsolete player skill rating fields safely.

Copy `.env.example` to `.env.local` and set:
```env
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
```

## Deploying & Automation

- [supabase-migrations.yml](.github/workflows/supabase-migrations.yml) pushes `supabase/migrations/**` on pushes to `main`.
- [ci.yml](.github/workflows/ci.yml) runs `npm test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build`.
- Deploy directly to Vercel with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and allow `https://<your-vercel-domain>/auth/callback` in Supabase **Authentication → URL Configuration**.

Environments, staging and production setup: see [docs/ENVIRONMENTS.md](docs/ENVIRONMENTS.md).
