# SmashTrack

Mobile-first badminton group tracker built with Next.js, TypeScript, Tailwind CSS, and Zod.

## Session Flow

Create a booking, select and confirm attendees, generate or manually choose teams, confirm individual betting pairs and amount, start the match, then record a winner or abandon it. Completed results show each person-to-person payment and offer a next match without recreating the session. Ending the session opens its match, player, betting, court-share, and settlement summary. Matches are always attached to their session.

## Run Locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Data is saved in this browser's local storage and survives refreshes on this device. It is not shared with other players or browsers. The interface labels this as **Local development mode**; do not use it as the group's production ledger.

## Checks

```bash
npm test
npm run lint
npm run build
```

The unit tests cover exact paise splits, team balancing, person-to-person bet direction, minimum-transfer settlement, player statistics, and the win-rate minimum.

## Supabase Schema

The initial normalized schema is in `supabase/migrations/202612060001_initial_schema.sql`. It defines group membership, players, sessions, attendance, matches, individual betting pairs, original betting transactions, court payments, settlements, RLS policies, audit logging, and the atomic `save_match_result` RPC.

To prepare a Supabase project:

1. Create a Supabase project and an organizer account under **Authentication → Users**.
2. Apply the migration with the Supabase CLI after linking the project: `npx supabase link --project-ref <project-ref>` then `npx supabase db push`.
3. In the Supabase SQL editor, create the group and grant the organizer membership. Replace the group name and placeholder UUID with your values:

```sql
with new_group as (
  insert into public.groups (name) values ('SmashTrack') returning id
)
insert into public.group_members (group_id, user_id, role)
select id, '<organizer-auth-user-uuid>'::uuid, 'organizer' from new_group;
```

The migration has not been executed in this workspace because PostgreSQL and Docker are unavailable. Apply it to a disposable Supabase project and verify it there before relying on its RLS or RPC behavior.

## Current Backend Limitation

The running application currently uses schema-validated browser-local storage. The Supabase schema and atomic RPC are prepared, but authentication and the UI's data-access layer are **not connected to Supabase yet**. No Supabase credentials are read by the application, and there is no `.env` file to configure at this stage. This is a working local MVP, not a shared production deployment.

Do not put a Supabase service-role key in the browser or commit credentials. Before group use, complete the Supabase Auth and data-access integration, then test the migration and RLS with organizer, recorder, and viewer accounts.

## Deploying

The Next.js app is Vercel-compatible and `npm run build` passes. A deployment made now still stores each user's data in that user's browser. Wait until Supabase Auth and persistence are wired and verified before using a Vercel deployment as the group's shared source of truth.