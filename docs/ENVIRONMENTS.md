# Environments

| Environment | Supabase project | App | Migrated by |
| --- | --- | --- | --- |
| Local | `supabase start` (Docker) | `pnpm dev` | `supabase db reset` |
| Staging | its own hosted project | Vercel **Preview** deployments | automatically on every push to `main` |
| Production | its own hosted project | Vercel **Production** | manually, with an approval |

The schema is one baseline migration (`supabase/migrations/20261213000000_baseline.sql`); later changes are new files next to it.

## One-time setup

1. **Create two Supabase projects**, e.g. `smashtrack-staging` and `smashtrack-prod`. Note each project's 20-character *project ref* (Settings, General) and set a database password.
2. **GitHub environments** (repo Settings, Environments): create `staging` and `production`. In each, add secrets
   `SUPABASE_ACCESS_TOKEN` (an account token from supabase.com/dashboard/account/tokens),
   `SUPABASE_PROJECT_ID` (that environment's project ref) and
   `SUPABASE_DB_PASSWORD` (that project's database password).
   On `production`, enable **Required reviewers** so a person must approve each run.
   Delete the old repository-level secrets with the same names once both environments work.
3. **Vercel**: in Settings, Environment Variables, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the **staging** values for the *Preview* scope and the **production** values for the *Production* scope.
4. **Auth redirect URLs**, in each Supabase project (Authentication, URL Configuration): allow `https://<domain>/auth/callback` (staging: your Vercel preview domain pattern, production: the production domain).
5. **First migration of each project** (both are empty): run the workflow once. For production: Actions, Supabase Migrations, Run workflow, target `production`.

## Day to day

- Merge to `main`: staging is migrated automatically and Vercel previews use staging data.
- Check staging, then ship to production: Actions, Supabase Migrations, Run workflow, target `production`, approve. The job prints a dry run of the pending migrations before applying them.
- Never edit an applied migration. Add a new file (`supabase migration new <name>`), run `supabase db reset` and `pnpm test:db` locally first.
- Regenerate types after schema changes: `pnpm db:types`.

## Wiping a hosted project (pre-launch only)

A push to `main` never wipes anything: it only applies migrations that are new. Because the history was collapsed
into one baseline migration, a project that still has the **old** migrations will refuse the push. Wipe it once:

- **Staging, from GitHub:** Actions, Supabase Migrations, Run workflow, target `staging`, tick `reset_database`,
  type `staging` in `confirm_reset`. It rebuilds the schema from the baseline. Production cannot be wiped this way.
- **Either project, from your machine:** `supabase link --project-ref <ref>` then `supabase db reset --remote --yes`
  (CLI 3.6.0 uses `--remote`, not `--linked`). Read what it says about auth users before confirming.

Only do this while there is no real data.
