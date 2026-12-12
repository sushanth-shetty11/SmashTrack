# SmashTrack Improvement Plan

Derived from the code review. Phases are ordered by risk reduction first, then structure, then polish and features. Each task lists files, approach, and an acceptance check. Estimates are rough single-developer days.

Verification for every phase (from SPEC.md): `pnpm test`, `npx next typegen && npx tsc --noEmit`, `pnpm lint`, `pnpm build`, `supabase db reset` when migrations change, and a manual pass at 390x844.

---


## Update: fresh-start decisions (no production data)
The user confirmed there is no real data anywhere, so structure may change freely and the databases may be wiped.
- **Done:** 12 incremental migrations replaced by one baseline, `supabase/migrations/20261213000000_baseline.sql`. Local database wiped and rebuilt from it; schema dump identical, 30/30 pgTAP tests pass. Types regenerated (`pnpm db:types`).
- **Done:** local-only (localStorage) mode removed: `src/lib/stores.ts`, `src/lib/local-store.ts`, all `mode` props, local notices, the settings "local" screen and every local fallback branch in `smashtrack.tsx`. With no Supabase env the app shows a "not configured" message. The offline queue (`sync-queue.ts`) stays; it is for flaky networks, not local mode.
- **Pending, needs your credentials:** wipe the hosted database (`supabase link` then `supabase db reset --linked`, or drop `public` and `supabase_migrations.schema_migrations` in the dashboard). Until then the Supabase Migrations workflow fails on history mismatch.
- **Still to do (no ordering constraint, all ahead of B7/B8):**
  1. ~~SQL as the only source of balances~~ **Done, with one deliberate change:** `get_player_balances(group, session, type)` is now the single server-side balance function and `create_settlement` uses it (previously the same SQL was inlined). The TypeScript balance code stays because the UI updates optimistically and offline; instead of deleting it, `pnpm test:parity` (`src/lib/balance-parity.db.test.ts`) proves TS and SQL agree on a seeded group (session and group scope, betting and combined, odd-paise court split, after a recorded settlement). Not yet run in CI.
  2. **Shell split done:** `smashtrack.tsx` 1,570 to 800 lines. Extracted `src/lib/api-client.ts`, `src/hooks/use-workspace-sync.ts` (optimistic patches, persisted queue, refresh), `src/hooks/use-app-route.ts` and `src/hooks/use-workspace-actions.ts` (all data mutations). **TanStack Query: decided against for now.** The persisted FIFO queue with idempotent ids and optimistic patches already covers what it would add, and swapping it in would mean re-proving offline replay. Revisit if reads need caching or background refetch. The remaining shell holds the player dialog and session editor state plus the layout; split those into their own hooks only if they grow.
  3. **Schema review done.** Changes in the baseline: signed-out (`anon`) role loses all table, sequence and function access except the shared-summary lookup, and trigger/maintenance functions are no longer callable by clients (previously everything was granted to `anon`); `settlements.settlement_type` no longer allows `'court'`; one player per name per group (case and space insensitive; API returns 409 with a clear message); `get_player_balances` reads the stored `court_share_paise` so the split rule lives in one place. 41 pgTAP tests, parity test still passes. Deliberately kept: `matches.game_scores` as validated jsonb (display-only, no server-side queries need rows). Still open: wipe the hosted database.

## Decisions

| Question | Decision | Why |
|---|---|---|
| CSR vs SSR | Keep the hybrid: server-rendered bootstrap, client-driven interaction | Courtside use needs instant taps and tolerance for bad signal. Server render is only valuable for first paint and auth. |
| Prisma | No. Keep supabase-js + SQL migrations + generated types + Zod | Prisma connects as a database role, so it bypasses RLS and `auth.uid()`. Your security model and atomic RPCs live in Postgres. |
| Server state | Add TanStack Query on the client | Replaces the hand-rolled refresh and retry logic. Keep a small mutation queue on top for FIFO ordering. |

---

## Phase 1: Data safety (about 4-5 days)

### 1.1 Stop rollbacks from wiping local edits
- Files: `src/components/smashtrack.tsx` (`queueGroupSync`, `apiJson`).
- Change:
  - Classify failures. Network error or 5xx: keep the task queued, retry with exponential backoff (1s, 2s, 4s, max 30s), and show a small "Syncing... / Offline, will retry" indicator.
  - 4xx (validation, 409): drop the task, toast the error, then refresh only that group.
  - Return a typed result from `apiJson`: `{ ok:false, kind:"network"|"client"|"server", status }`.
- Accept: with devtools set to Offline, score a game, go back online, and it syncs with no rollback and no duplicate.

### 1.2 Persist the sync queue
- Files: new `src/lib/sync-queue.ts`; `smashtrack.tsx`.
- Change: serialize queued tasks as data (`{id, method, url, body, coalesceKey}`) instead of closures, so they can be stored in IndexedDB (use `idb-keyval`). Replay on load, before the first refresh.
- Requires every mutation to be idempotent (see 1.3 and 1.4).
- Accept: close the tab with pending items, reopen, and they sync once.

### 1.3 Atomic settlement creation
- Files: new migration `create_settlement_rpc.sql`; `src/app/api/settlements/route.ts`.
- Change: `create_settlement(p_group_id, p_id, p_session_id, p_from, p_to, p_amount, p_type)`:
  - checks `can_manage_group`,
  - takes `pg_advisory_xact_lock(hashtext(p_group_id::text))`,
  - recomputes balances in SQL (a view or function `player_pair_balance`),
  - raises if over-settled,
  - inserts with `on conflict (id) do nothing` and returns the row.
- The route becomes parse -> auth -> rpc, removing about 150 lines.
- Make `id` required in the Zod schema. The client already generates UUIDs.
- Accept: two parallel requests for the same debt result in one success and one clean 409.

### 1.4 Idempotency audit for other routes
- Files: `api/matches`, `api/sessions`, `api/sessions/[id]/court-payments`, `api/players`.
- Check each POST accepts a client `id` and treats a duplicate as success (return the existing row), not an error. Replace the string matching on `23505` with `error.code` only.

### 1.5 Single source of truth for balance math
- Files: `src/lib/settlement.ts`, new SQL function from 1.3.
- Change: the SQL function becomes authoritative for validation. Keep the TS version for instant UI, and add a test that runs both on the same fixtures (use a seeded local Supabase in CI).
- Accept: a fixtures test fails if the two disagree.

### 1.6 Transfer minimization determinism
- File: `src/lib/settlement.ts` `minimizeTransfers`.
- Change: sort entries by `playerId` before searching so the result is stable. Add tests for 10-14 players with random balances: sums are zero, transfer count is at most n-1, and the same input gives the same output.

---

## Phase 2: Quality net (about 3 days)

### 2.1 CI
- New `.github/workflows/ci.yml`: install with pnpm, then lint, typecheck, test, build. Cache pnpm store and `.next/cache`.

### 2.2 API route tests
- Add tests with `tsx --test` against a local Supabase (CI uses `supabase start`). Cover: unauthenticated -> 401, viewer role -> 403, cross-group id -> rejected, settlement over-limit -> 409, duplicate id -> idempotent.

### 2.3 End-to-end smoke test
- Add Playwright at 390x844. Flow: sign up -> add 4 players -> create session -> start 2v2 -> score -> end session -> settle -> mark paid -> numbers match.
- Add one offline test for 1.1.

### 2.4 RLS review
- Write a SQL test file (pgTAP or plain `do $$` asserts) proving a member of group A cannot read or write group B rows in every table, and that `recorder` cannot change group settings.

---

## Phase 3: Architecture (about 6-8 days)

Do this after Phase 2 so tests protect the refactor.

### 3.1 Extract state from `smashtrack.tsx` (1,457 lines)
- New folders: `src/features/{sessions,matches,players,settlements}/` each with `api.ts`, `hooks.ts`, `mutations.ts`.
- Add `src/lib/optimistic.ts`: `optimisticMutation({ apply, request, onError })`. It replaces the 15 hand-written `queueGroupSync(groupId, () => apiJson(...))` blocks.
- Shrink `smashtrack.tsx` to routing and layout only (target under 300 lines).
- Do one feature at a time. Order: players (smallest), settlements, sessions, matches.

### 3.2 TanStack Query
- Add `@tanstack/react-query`. Seed the cache with `initialBootstrap` so the server render still works. Use `setQueryData` for optimistic updates and `invalidateQueries` after the queue drains.
- Keep the FIFO queue from 1.2 as a mutation-ordering layer.

### 3.3 Decide on local mode
- Option A (recommended): remove the localStorage mode (`stores.ts`, `local-store.ts`, the `isSupabaseMode ?` ternaries). Dev uses local Supabase.
- Option B: keep it, but hide it behind one `WorkspaceRepository` interface with two implementations.
- Needs your call. A removes about 20 branches.

### 3.4 Scale the workspace load
- Files: `src/lib/supabase/repository.ts`, `api/workspace`.
- Change: the initial load returns players, all non-completed sessions, and the last 10 completed ones with their matches. Add `GET /api/sessions?before=<date>` for history, loaded when the user scrolls to or opens older sessions. Settlement balances need all matches, so compute outstanding balances in SQL (a view) and send a summary instead of raw history.
- Accept: a group with 500 matches loads under 300 KB.

### 3.5 CSS migration
- Goal: shrink `globals.css` (8,190 lines) without a risky big-bang.
  1. Move design tokens to `:root` at the top (colors, spacing, radii, shadows).
  2. Split into `styles/{base,layout,sessions,matches,players,settlement,auth}.css`, imported in `layout.tsx` unchanged in order. No visual diff expected.
  3. Convert one component at a time to CSS Modules or Tailwind when you touch it. Delete dead selectors (check with `purgecss --rejected` or coverage in devtools).
  4. Add the mobile-width check from SPEC to the Playwright smoke test (`scrollWidth <= innerWidth`).

### 3.6 Types
- Regenerate `database.types.ts` with `supabase gen types typescript --local` in a script (`pnpm db:types`) and in CI, failing if it differs. Remove the `as unknown as string` casts in route handlers by typing RPC args from it.

---

## Phase 4: UX, accessibility, animation (about 6-7 days)

### 4.1 Accessibility pass
- Build one shared `<Modal>` (focus trap, Escape to close, return focus, `inert` on the background, scroll lock) and use it in `confirm-dialog`, `player-dialog`, `session-editor-modal`, the end-session overview, and the date picker.
- Team identity: show an "A"/"B" label or icon beside teal and purple everywhere.
- Contrast: audit muted text against `#faf5e8` and `#fffdf8`; fix anything below 4.5:1.
- Add `aria-live="polite"` to the toast viewport and the sync indicator.
- Run axe through Playwright on the main screens.

### 4.2 Live scoring
- Large +1 / undo controls in `game-points-editor.tsx`, with `navigator.vibrate(10)` where supported.
- Wake Lock while a match is `in_progress` (`navigator.wakeLock.request("screen")`), re-requested on `visibilitychange`.
- Undo toast for completing a match, ending a session, deleting a session, and marking a payment paid. Delay the server call about 5 seconds while the undo is available, or call a compensating endpoint.

### 4.3 First run and empty states
- A short onboarding card on empty Sessions: add players, then start a session. Use copy from the `design:ux-copy` guidance.

### 4.4 Dark mode
- With tokens from 3.5 in place, add a `prefers-color-scheme: dark` token set plus a manual toggle in Settings. Update `themeColor` in the viewport accordingly. Verify the team colors keep contrast on dark.

### 4.5 Motion
- Respect `prefers-reduced-motion` in CSS keyframes (add one global rule) as well as through `MotionConfig`.
- Add: count-up on net amounts, standings reorder using `layout`, skeletons during refresh, `layoutId` card-to-detail transition. Animate only `transform` and `opacity`.

### 4.6 Offline shell
- Update `public/sw.js`: precache the app shell and static chunks (use a build-time manifest or a library such as Serwist), serve the last known navigation when offline, and bump `CACHE_NAME`. Show a clear "Offline" badge (already driven by `useOnlineStatus`).

---

## Phase 4B: Visual and motion overhaul (about 10-14 days)

Supersedes 4.2, 4.4 and 4.5 where they overlap. Guardrails: animate only `transform` and `opacity`; springs (stiffness 400, damping 30) for UI, 150-250ms ease-out for fades, nothing over 400ms except celebrations; honour `prefers-reduced-motion` in both `MotionConfig` and CSS; `LazyMotion` with `domAnimation`; lazy-load confetti; `content-visibility: auto` on long lists; test on a low-end Android phone.

### B1 Foundations
- Shared `<Sheet>` (bottom sheet: slide up, drag-down dismiss, dimmed backdrop, half/full snap) and `<Modal>`; migrate session editor, player picker, end-session overview, confirm dialogs.
- Motion tokens in one file (`src/lib/motion.ts`): springs, durations, variants, stagger helper.
- Haptics helper (`src/lib/haptics.ts`) with patterns for score, win, paid, error.
- Skeleton components shaped like session, player and transfer rows.
- Toasts from the top on mobile with a progress bar and swipe-to-dismiss.
- Avatars with a stable name-hash colour.

### B2 Live match screen
- Full-width team score tiles (teal / purple), 72px+ Barlow Condensed numbers, tap a tile to add a point.
- Number roll (`AnimatePresence mode="popLayout"`), tap compress, touch ripple, 10ms vibrate.
- Game point / match point / deuce tags with a slow pulse glow.
- Game-win moment: winning tile fills for about 400ms, small confetti, "Undo" toast.
- Last-point undo chip (5 seconds).
- Serving indicator (optional, only if serve is tracked).
- Wake Lock while a match is live; breathing "Live" dot.

### B3 Navigation and transitions
- Direction-aware page transitions with parallax on the page underneath, driven by history direction.
- Shared-element (`layoutId`) session card to session screen, and player card to player detail.
- Swipe-from-left-edge to go back, with the page following the finger.
- Bottom nav icon bounce, fade out on detail screens.
- Floating "+ Add match" shrinks on scroll down, expands on scroll up.

### B4 Lists and data
- Staggered entrance (first 8 only, once).
- Skeletons during load and refresh.
- `layout` glide for player chips (add, sit out, rejoin).
- Drag between Team A / Team B with drop-target highlight.
- Swipe actions: right to mark a transfer paid, left to delete a session.
- Pull-to-refresh with an animated shuttlecock.
- Standings reorder with `layout`; net amounts count up from zero.

### B5 Settlement and money
- Mark-paid pill morphs to a green check (SVG `pathLength` draw), row dims and moves to the settled group.
- "₹X of ₹Y settled" progress ring or bar.
- Dash animation on From to To arrows on first appearance.
- "All square" celebration state.

### B6 Stats and charts
- Bars grow from zero and sparklines draw in with `whileInView`, once only.
- Head-to-head tug-of-war bar (teal/purple win share) with tap-to-filter.
- Last-five W/L form dots that pop in sequentially.

### B7 Visual polish
- Paper background with about 3% SVG grain; layered soft shadows instead of flat borders.
- Type: Barlow Condensed uppercase for big numbers and headings; JetBrains Mono tabular numbers for money.
- Colour roles audit: teal/purple for teams only, green received/settled, red owed, cobalt for primary actions only.
- Status pills with distinct icon and tint; live pill pulses.
- One Lucide stroke width (1.75); custom shuttlecock and racket icons.
- Illustrated empty states (court with faded shuttle, bench).
- Dark mode (deep green-black court palette), sun/moon morph toggle.

### B8 Micro-interactions
- Haptics on score, win, paid, error.
- Input focus: label lift and underline draw.
- Pressed button state (shadow collapse, 1px translate).
- Error shake (8px, 300ms).
- Long-press player chip quick menu (add to team A or B, sit out, view stats). Done, not yet viewed in a browser; no swap.

---

## Phase 5: Features (about 5-7 days)

### 5.1 Head-to-head and partner stats
`src/lib/statistics.ts` already holds most of the data. Interpreting "partner vendor chats" as partner win-rate charts. If you meant something else, tell me.
- Pure functions in `statistics.ts` (with tests):
  - `getHeadToHead(matches, playerA, playerB)`: wins each, point differential, net betting amount, last 5 results.
  - `getPartnerStats(matches, playerId)`: for each partner, matches together, win rate, point differential. Sort by sample size, and show "low sample" under 3 matches.
  - `getOpponentStats(matches, playerId)`: same, versus opponents.
- UI:
  - In `player-stats-report.tsx`, add "Partners" and "Rivals" sections: a horizontal bar per partner (win rate) with the match count beside it, and a form strip of the last 5 results.
  - Add a head-to-head screen at `/players/<id>/vs/<otherId>`: a split scoreboard, a trend line of cumulative wins, and recent matches. Add the route in `navigation.ts`.
- Charts: use plain SVG bars and a sparkline, no new dependency. Use the team palette and add text labels so color isn't the only cue.
- Accept: numbers match the match history on the Matches page for a seeded dataset.

### 5.2 UPI pay links
- Add an optional `upi_id` to `players` (migration, Zod, dialog field). On a transfer row, show "Pay" -> `upi://pay?pa=<id>&pn=<name>&am=<rupees>&cu=INR&tn=SmashTrack`. Tapping Pay does not mark the transfer as paid; the receiver still confirms.

### 5.3 Better share text
- Format the WhatsApp message with bold names, aligned amounts and a link to the summary code. Test on real WhatsApp.

### 5.4 Later
- Season CSV export.
- Recurring sessions and RSVP.
- A shuttle-cost line next to court cost.
- Read-only viewer role using the summary code.

---

## Suggested order and checkpoints

1. Phase 1 (1.1 -> 1.3 -> 1.4 -> 1.2 -> 1.5 -> 1.6), then run the app and test the offline behaviour by hand.
2. Phase 2 before any refactor.
3. Phase 3: players -> settlements -> sessions -> matches, one PR each.
4. Phase 4 and 5 can run in parallel with Phase 3 after 3.1 is done for the feature involved.

Each task is a separate PR, so a regression can be reverted without losing the rest.

## Risks
- 1.2 (persisted queue) changes the core data flow. Build it behind a flag first.
- 3.1 and 3.2 touch most of the app. Don't start them without the Phase 2 tests.
- 3.4 changes what the client holds in memory. Check every screen that assumes it has all matches (statistics, settlements).
- 4.2 undo with a delayed server call can lose data if the tab closes during the delay. Prefer compensating endpoints for anything involving money.


## Update: environments
Staging/production split prepared in code: `supabase-migrations.yml` migrates **staging** on push to `main` and **production** only by manual run with the `production` environment (add required reviewers); per-environment secrets; dry run before apply. Setup steps for you (create the second Supabase project, GitHub environments, Vercel preview vs production variables, auth redirect URLs) are in `docs/ENVIRONMENTS.md`. Not executed: nothing was created in Supabase, GitHub or Vercel.

## Update: B7 status
Done (unverified visually): sun/moon theme toggle with no-flash boot script and dark court palette, paper grain, layered card shadow, mono tabular money and condensed display numbers, status pills with marks and a pulsing live dot, one icon stroke weight, court-line empty-state art. Not done: custom shuttlecock/racket icon set beyond the pull-to-refresh shuttle, full colour-role audit of ~95 hard-coded colours (dark mode may show a few light tints).


## Scoring, confetti and leaderboard (added after the browser review)

- Done: live tap-to-score scoreboard removed (scores are entered after the match, as stepper tiles with a 21 quick-fill; ties and half-filled games are rejected). Wake lock went with it.
- Done: confetti burst on confirming a winner (canvas, reduced-motion aware).
- Done: design tokens for radius, type size and spacing; 300+ raw values mapped onto them. New CSS uses the tokens.
- Done: session card, match row and players row redesigned; players list shows the metric being ranked.
- Next, leaderboard: a Leaderboard tab with a period filter (all time, this month, per session), ranked by win rate with a minimum-matches floor, plus most wins, longest streak, best partner and biggest point diff.
- Next, analytics: win-rate trend line per player, partner matrix (win rate by pairing), head-to-head screen (already planned in B6), money over time, and a season recap page that is shareable by code.
