# SmashTrack

Mobile-first badminton group tracker built with Next.js, TypeScript, Tailwind CSS, Zod, and Supabase (Auth + PostgreSQL).

## Session Flow

Create a booking, select and confirm attendees, generate or manually choose teams, confirm player pairings and the match amount, start the match, then record a winner or cancel it. Completed results show each person-to-person payment and offer a next match without recreating the session. Ending the session opens its match, player, match-payment, court-share, and settlement summary. Matches are always attached to their session.

## Run Locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

- **Without Supabase env vars (`.env.local` absent):** the app runs in **Local development mode** using schema-validated browser `localStorage`.
- **With Supabase env vars configured:** the app switches to **Supabase Auth + PostgreSQL**, requiring sign-in and syncing players, sessions, matches, court reimbursements, and betting settlements across devices.

## Checks

```bash
npm test
npm run lint
npm run build
```

The unit tests cover exact paise splits, team balancing, person-to-person payment direction, minimum-transfer settlement, player statistics, and the win-rate minimum.

## Supabase Backend & Database Setup

Database migrations live in `supabase/migrations/`:
1. `202612060001_initial_schema.sql` — normalized tables (`groups`, `group_members`, `players`, `sessions`, `session_players`, `matches`, `match_players`, `betting_pairs`, `financial_transactions`, `court_payments`, `settlements`, `audit_log`), RLS policies, triggers, and `save_match_result` RPC.
2. `202612090001_group_onboarding_and_rpcs.sql` — group invite codes, self-serve `create_group_with_owner` / `join_group_by_invite`, member directory & role management RPCs, and `delete_match_record`.

To connect your Supabase project:

1. Create a Supabase project and enable Email authentication under **Authentication → Providers**.
2. Push both migrations using the Supabase CLI:
   ```bash
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```
   *(Or run both SQL files in order in the Supabase SQL Editor.)*
3. Copy `.env.example` to `.env.local` and set your project credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<your-publishable-or-anon-key>
   ```
   *(Both `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are supported.)*
4. Restart `npm run dev`, sign up in the app, and create a badminton group (or join an existing one with an invite code). Organizers can promote members to `organizer` or `recorder` or keep them as `viewer` in **Settings**.

Do not put a Supabase service-role key in `.env.local` for browser access or commit credentials.

## Deploying & Automation

### Automatic Migrations (GitHub Actions)
[supabase-migrations.yml](.github/workflows/supabase-migrations.yml) pushes `supabase/migrations/**` to Supabase on pushes to `main` (and supports manual runs via **Actions → Supabase Migrations → Run workflow**). Add these **Repository Secrets** in GitHub (**Settings → Secrets and variables → Actions**):

- `SUPABASE_ACCESS_TOKEN` — personal access token from Supabase **Account → Access Tokens**
- `SUPABASE_PROJECT_ID` — your Supabase project reference ID
- `SUPABASE_DB_PASSWORD` — your Supabase database password

[ci.yml](.github/workflows/ci.yml) runs `npm test`, `npx tsc --noEmit`, `npm run lint`, and `npm run build` on pushes and pull requests.

### Vercel Deployment
The Next.js app is Vercel-compatible (`npm run build` passes). Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) to your Vercel environment variables and ensure `https://<your-vercel-domain>/auth/callback` is allowed in Supabase **Authentication → URL Configuration**.
