# SmashTrack — Product, Architecture & Redesign Specification

> Persistent handoff specification capturing agreed product behavior, user preferences, architecture/database decisions, reusable components, and mobile-first UX rules.

---

## 1. End Goal & Product Brief

**SmashTrack** (*"Courtside Scorebook"*) is a mobile-first badminton session, match, and settlement tracker for recurring casual/group play (typically 5–8+ players, 1–2 courts).

### Target End-to-End Flow
1. **Direct Sessions Entry & Session Setup (All in One Place)**:
   - `/` opens directly to **Sessions** (no `Home` / `Dashboard` tab).
   - Bottom navigation has **3 equal tabs (`Sessions | Players | Settle`)** and hides automatically on session, match, and player detail screens.
   - Organizer creates or edits a session in a streamlined modal:
     - **Session name** is optional — if left blank, it auto-generates from short date + time of day (`Morning` `< 12:00`, `Afternoon` `12:00–16:59`, `Evening` `>= 17:00`) + start time (e.g. `12 Dec · Evening 7:00 PM` via `buildDefaultSessionName`).
     - **Starts / Ends** sit on **one single row** using compact `<input type="time">` pickers; changing `Starts` preserves the current duration on `Ends` (`shiftEndTimePreservingDuration`).
     - **Court booked by**, **Date**, **Court cost (₹)**, **Bet / player (₹)**, and **Attending players** are configured in one place, with `PlayerSuggestionInput` suggesting unadded active roster players as you type.
   - `startTime`, `endTime`, `courtCostPaise`, and late-arriving player check-ins remain editable while `scheduled` or `active` (until court payments are recorded).
2. **Inside Session (`/sessions/<id>`)**:
   - Clean header with flat `← Back`, status pill, `Edit`, and a clearly visible `End session` pill (disabled while a match is `Live`).
   - Sticky `Live Match #N · Tap to enter score & winner` shortcut banner whenever a match is in progress.
   - Compact `Players` glance tiles (`W–L` + net) tapping through to a full-screen scrollable Player Log (`/sessions/<id>/players/<playerId>`), plus `+ Player` drawer reusing `PlayerSuggestionInput`.
   - Floating **`+ Add match`** pill (`.floating-add-match-fab`) anchored at bottom-right while scrolling.
3. **Match Setup & Live Scoring (`/sessions/<id>/matches/new` & `/matches/<matchId>`)**:
   - **Team A Deep Teal (`#0f5e6e` / `#e3f2f4`)** vs **Team B Deep Purple (`#613577` / `#f4ebf8`)**.
   - Remembers previous match format (`1v1` / `2v2`) and last match's per-player stake within the session.
   - Fair rotation (`suggestFairTeams`) prioritizes equal match counts, back-to-back rest (`Rested` tag on waiting chips), unseen partnerships (*played with*), and unseen opponents (*played against*); users can tap any player to slot, `Sit out` / `Rejoin` via consistent compact pills, or re-shuffle.
   - Supports **up to 2 concurrent `in_progress` matches** (2 courts).
   - **Live Winner Selection**: Always-visible optional `GamePointsEditor` (`G1..GN`); when entered game points decide a clear winner (`winnerHint` `"A"` or `"B"`), the opposing team's winner button is **disabled** (`Points favor Team X`).
   - **Completed Match Detail**: Side-by-side scoreboard, game-by-game breakdown + inline optional `GamePointsEditor`, **team-grouped `Session record`** (Team A Teal card + Team B Purple card showing each player's `W–L` and match result/point diff — *not* redundant `Getting vs Spending`), plus 1-tap **`Rematch`** and `Add match #N`.
4. **End Session Overview & Deduplicated Summary**:
   - Tapping `End session` opens a **Pre-End Session Overview** modal showing matches played, court cost, and each player's `W–L`, net betting standing, and court share before confirming.
   - Confirming transitions to `SessionSummaryView` with **no duplicated session title/date/time header**, read-only shareable summary code, MVP + standings, integrated **Split Mode (`Separate | Combined + Court`)**, and 1-tap **`Share`** (WhatsApp/clipboard split).
5. **Settlements (`/settle` & `SessionSummaryView`)**:
   - Session-grouped settlement cards with `All | Open | Settled` filter pills and an integrated **`Separate | Combined + Court`** Split Mode segmented control (**`Separate` / court fees excluded by default**).
   - Arrow-based **`From → To`** transfer rows (`SettlementTransferRow`) with tabular amounts and a compact `26px`-tall **`Mark paid`** pill (`✓ Paid` + `Undo`).
   - `POST /api/settlements` accepts optional `sessionId` so session-scoped transfers validate against that session's balances without being blocked by opposing balances in other sessions.

---

## 2. Decisions Locked In

| Topic | Decision |
|---|---|
| **Rendering Architecture** | **Hybrid SSR initial workspace bootstrap + CSR interactive client shell.** Fast initial paint & secure server-side Supabase auth, plus 0ms courtside responsiveness via client state & FIFO API sync queue (`/api/*`). |
| **Backend / ORM** | **Keep `@supabase/supabase-js` + `@supabase/ssr` + SQL migrations + Zod.** Do **not** migrate to Prisma (preserves Supabase RLS, `auth.uid()`, Postgres triggers, and atomic RPCs). |
| **Local Dev Setup** | Local Supabase via Docker/Colima (`http://127.0.0.1:54321`, Studio `54323`, Mailpit `54324`, Postgres `54322`) configured in `.env.local` (with `localStorage` fallback when env vars are absent). |
| **Theming & Tokens** | **Courtside Scorebook palette** (`#faf5e8` paper, `#fffdf8` surface, `#1f4388` Cobalt Ink primary buttons, `#0f5e6e` Team A Teal, `#613577` Team B Purple, `#1b6b46` settled green, `#c93b2b` danger/debit). **Fonts**: `Barlow Condensed` (display), `Plus Jakarta Sans` (body/UI), `JetBrains Mono` (monospace/numbers). |
| **Animations** | **Framer Motion (`motion`)** wrapped in `<MotionConfig reducedMotion="user">` (`AnimatePresence` route/modal/drawer transitions, `layoutId` sliding pills on bottom nav & Split Mode bar, `layout` chip glides, and `whileTap` feedback). |
| **Error Clarity (Offline vs. Server/DB)** | Check `navigator.onLine`: only report `"No internet connection"` when `!navigator.onLine`; when online but `fetch` fails or DB is down (`503` on `/api/workspace`), report `"Could not reach the server or database..."` with a 1-tap **`Retry`** button. |
| **Reusable Components** | Shared `SettlementTransferRow`, `PlayerSuggestionInput`, and `GamePointsEditor` instead of duplicated inline UI. |

---

## 3. Key Architectural Safeguards & Fixed Bugs

1. **Duplicate IDs & Stuck "Start Match" Prevention**:
   - `startSessionMatch()` mints fresh `crypto.randomUUID()` IDs for `bettingPairs`, clears `draftBettingPairs`, uses an in-flight submit lock, and handles Postgres `23505` cleanly in `/api/matches`.
   - `in_progress` matches always render directly from `matches` regardless of `workflowStep` so live matches can never be stranded.
2. **Session-Scoped Settlement Validation**:
   - `SettlementPage` passes `sessionId` to `recordBettingPayment` → `POST /api/settlements`, scoping balance verification to that session's matches (and court fees when `settlementType === "combined"`).
3. **Mobile-First CSS Discipline**:
   - `.session-card-footer.clean-footer` overrides `@media (max-width: 760px)` stacking via `:not(.clean-footer)` so cards keep a transparent single-row footer.
   - `.waiting-chip-wrap` uses `align-items: center` with `28px` `.waiting-player-chip.compact` so player names and `Sit out` / `Rejoin` pills align cleanly.
   - Route transitions automatically reset scroll (`window.scrollTo({ top: 0, behavior: "instant" })`) so detail headers never tuck under the sticky mobile top bar.

---

## 4. Verification & Workflow Rules
- Follow Next.js `16.5.0` conventions (`AGENTS.md` / `node_modules/next/dist/docs/`).
- Develop against local Supabase (`127.0.0.1:54321`) + `pnpm dev` (`localhost:3000`).
- **Always verify UI strictly in mobile view (`390×844`)** (checking `scrollWidth <= innerWidth` and zero console errors), alongside:
  - `supabase db reset` (whenever `supabase/migrations/` changes)
  - `pnpm test`
  - `npx next typegen && npx tsc --noEmit`
  - `pnpm lint`
  - `pnpm build`
