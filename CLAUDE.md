# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

**Coach Hub** — a platform for personal trainers/coaches (Czech-language product) to manage clients, training plans, bookings, messaging, payments, and a partner/rewards program. React + Vite + shadcn-ui, backed by our own Supabase project `vgkydxpfpnajmdfazcnb` (org "Coach Hub", Pro; moved off Lovable Cloud on 2026-12-04, see `docs/MIGRACE-SUPABASE.md`). Lovable is disconnected from the repo.

`src/integrations/supabase/types.ts` is generated from the database — regenerate it after schema changes (`npx supabase gen types typescript --project-id vgkydxpfpnajmdfazcnb --schema public > src/integrations/supabase/types.ts`), don't hand-edit it.

## Commands

```sh
npm run dev          # start Vite dev server on port 8080
npm run build         # production build
npm run build:dev     # development-mode build
npm run lint           # eslint .
npm run test            # vitest run (single run)
npm run test:watch      # vitest watch mode
npx vitest run src/path/to/file.test.ts   # run a single test file
npm run dev:mock      # the app on made-up data (dev/mock), no sign-in: /dashboard?as=coach, /klient?as=client
npx playwright test                          # e2e smoke tests in e2e/ (starts dev:mock)
```

Package manager: `npm` (package-lock.json is authoritative).

Database/functions: Supabase CLI, repo linked to the production project. Hosted changes (`db push`, `functions deploy`, data writes) only with Jiří's explicit OK — see the `/db-deploy` skill. Read-only: `npx supabase db query --remote --read-only "…"`.

## Architecture

### Stack
- Vite + React 18 + TypeScript, `@vitejs/plugin-react-swc`
- Routing: `react-router-dom` (all routes declared flat in `src/App.tsx`, no nested route config)
- UI: shadcn-ui components in `src/components/ui/**` (generated via `components.json`, aliases `@/components`, `@/lib`, `@/hooks`) + Tailwind CSS with HSL CSS-variable design tokens (see `tailwind.config.ts` / `src/index.css`) — use the semantic tokens (`primary`, `muted`, `success`, `warning`, `destructive`, `sidebar-*`, etc.) rather than hardcoded colors
- Data/server state: `@tanstack/react-query`
- Backend: Supabase (Postgres, Auth, RPC, migrations in `supabase/migrations/`, project config in `supabase/config.toml`)
- PWA: `vite-plugin-pwa` (manifest + Supabase API runtime caching configured in `vite.config.ts`)
- Path alias: `@/*` → `src/*`

### Two parallel app shells (coach vs. client)
The app serves two audiences from one codebase, each with its own layout, nav, and route prefix:
- **Coach** ("trenér") routes are unprefixed (`/dashboard`, `/clients`, `/training`, `/calendar`, `/gyms`, `/messages`, `/payments`, `/benefits`, `/admin/*`, `/settings`) and wrapped in `AppLayout`.
- **Client** ("klient") routes live under `/klient/*` (Czech path segments, e.g. `/klient/treninky`, `/klient/kalendar`, `/klient/platby`) and are wrapped in `ClientLayout`.
- `CoachShell` / `ClientShell` in `App.tsx` wrap pages in `RoleGuard`, which requires a session, finished onboarding and an allowed role (coach+admin, or client+admin); the signed-in profile comes from `useCurrentProfile` (`src/hooks/use-current-profile.ts`). `RoleSwitcher` is an unused floating UI control that only navigates.
- `TimerPage` is shared between both shells (mounted at both `/timer` and `/klient/casovac`).

### Auth & authorization
- Session/auth via Supabase Auth (`supabase.auth.getUser()`), token storage in `localStorage`.
- Role checks (admin vs. coach) go through the Postgres RPC `get_user_role(_user_id)` — see `AdminGuard.tsx` and `AppLayout.tsx` for the pattern: fetch user, call the RPC, gate UI/redirect based on the result. Admin-only routes (`/admin`, `/admin/partners`, `/admin/campaigns*`, `/admin/approvals`) are wrapped in `<AdminGuard>` inside `<CoachShell>`.
- Google sign-in uses `supabase.auth.signInWithOAuth` (`src/components/GoogleSignIn.tsx`) and stays hidden until `VITE_GOOGLE_LOGIN=true` (needs an OAuth client in the Supabase dashboard). No Apple sign-in.

### Domain model
Supabase tables (see `supabase/migrations/`):
- Accounts & access: `profiles` (`role` coach/client/admin, `assigned_coach_id` for clients — both protected by a trigger, only admins or trusted contexts may change them), `user_settings`, `client_invites`.
- Coaching: `client_intake` (client's onboarding answers), `coach_client_records` (coach-private status/tags/notes), `workout_plans` (exercises as jsonb `PlanExercise[]`), `coach_exercises`, `workout_logs`, `progress_entries`, `messages` (one conversation per coach↔client pair, realtime; mark read via RPC `mark_conversation_read`).
- Scheduling: `coach_slots`, `slot_bookings` (clients book/cancel only via RPCs `book_coach_slot` / `cancel_client_booking`), `slot_share_log`.
- Business: `client_packages` (session credits; a trigger consumes one when a booking becomes `completed`), `payments`.
- Places: `gyms`, `coach_gyms`, `gym_reviews`.
- Group invitations: `slot_invitations` (app clients and plain e-mails; created by RPC `invite_to_slot`, answered by `respond_to_slot_invitation(token)` — also anonymously from the e-mail link page `/pozvanka/:token`; e-mails sent by edge function `send-slot-invitations`; never deleted, `withdraw_slot_invitation` instead so e-mail limits hold).
- Partner program: `promo_campaigns`, `campaign_rules`, `promo_codes`, `partners`, `partner_audit_log`, `redemptions`, `reward_history`, `eligibility`, `coach_benefits`, `coach_certificates`, `client_challenges`.

Older code queries some tables untyped through `from()` / `rpc()` in `src/lib/db.ts`, which also holds row interfaces. `src/lib/domain.ts` holds client-side domain types (`PlanExercise`, `PlanStatus`, `ClientStatus`, `ExerciseCategory`, …), the built-in exercise library and status colors; `src/lib/plan-templates.ts` holds plan templates.

RLS policies are covered by offline tests in `supabase/tests/rls.test.ts` (PGlite applies every migration with a stubbed `auth` schema) — add a case there when changing policies.

### Push notifications
Web push (PWA). Domain triggers (`private.notify_*` in `supabase/migrations/20261006100000_push_notifications.sql`) call `enqueue_notification()`, which writes to the `notification_events` outbox — skipping the actor, users without a device and categories switched off in `user_settings.notification_settings.<category>.push`. pg_net then pings the `send-push` edge function (`verify_jwt = false`; it only drains the queue via `claim_notification_events`), which delivers with VAPID keys from the function secrets `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`. A pg_cron job (`private.push_cron_tick`, every 5 minutes) enqueues training reminders and re-pings the worker. Client side: `src/lib/push.ts` (subscribe, per-user opt-in, detach on sign-out; the public VAPID key lives here), `public/push-sw.js` (imported into the Workbox SW), `PushNotificationsCard` in Settings and `EnablePushBanner` on dashboards. To add an event, add a trigger that calls `enqueue_notification` with an existing category, plus a case in `supabase/tests/notifications.test.ts`.

### Partner/rewards rule engine
`src/lib/partner-engine.ts` implements a small rule engine for campaign eligibility and challenge completion: `RuleType` (`min_attendance`, `min_sessions_month`, `plan_completion`, `course_completion`, `manual_approval`, `streak_days`, `weight_goal`, `custom_metric`) combined with an `Operator` (`eq`/`gt`/`gte`/`lt`/`lte`) against a numeric threshold, producing `RuleResult`/`EligibilityResult`. Extend by adding new `RuleType` values and evaluators here, keeping it in sync with `campaign_rules`/`eligibility` tables.

### Looks (themes) and avatars
- Two looks, switched in Settings (`src/lib/theme.ts`): **Studio** (light) and **Iron** (dark, applied with the `dark` class, so `dark:` utilities are Iron) plus **Automaticky** (follows the phone's light/dark mode). Tokens, fonts and radius per look in `src/index.css`; `.label-caps` / `.hazard-stripes` helpers; `useResolvedTheme()` for components that draw differently per look. `Logo` picks the Iron logo variant.
- Avatars (`src/components/avatar/`): `PlateBadge` (weight plate with initials or photo, default), `CrestBadge` (club crest with a symbol), `MedalBadge` (challenges); `UserAvatar` picks from `profiles.avatar_style` / `avatar_symbol`. `AvatarEditor` (Settings, onboarding) removes photo backgrounds on the device (`src/lib/photo-background.ts`, MediaPipe selfie segmenter, model in `public/models/`).
- Phone UI: `MobileNav`, `NextLessonCard` on dashboards, `calendar/MobileDayAgenda`, live workout `pages/client/WorkoutSessionPage.tsx` (steps from `src/lib/workout-session.ts`).

### Navigation customization
`src/hooks/use-tab-order.ts` backs `TabOrderDialog.tsx` and lets users (per role, "coach" vs. client) reorder/pin bottom-nav tabs, splitting `navItems` into `mainItems` (visible) and `overflowItems` (behind a "More" menu) — both `AppLayout` and `ClientLayout` use this pattern for their mobile nav.

## Claude Code automation (`.claude/`)
- Hooks (`.claude/settings.json` → `.claude/hooks/`): `protect-files.sh` blocks hand edits to the generated `types.ts`, env/secret files and migrations already on `origin/main`; `migration-gate.sh` asks before pushing a new migration together with `src/` changes to `main`; `verify-on-stop.sh` runs `tsc` (and `vitest run supabase` when migrations/tests changed) before Claude finishes.
- Skills: `/db-deploy` (apply migrations / deploy functions with the Supabase CLI + verification), `/new-migration`, `/verify-prod`.
- Agent: `rls-reviewer` — run on new migrations before applying them.
- CI: `.github/workflows/ci.yml` — typecheck, tests, build on every push and PR.

## Testing
- Unit/component tests: Vitest + Testing Library + jsdom, files matched by `src/**/*.{test,spec}.{ts,tsx}`, setup in `src/test/setup.ts`.
- RLS: `supabase/tests/*.test.ts` run in Node with PGlite (included in `npm run test`).
- E2E: Playwright smoke tests in `e2e/` against `npm run dev:mock` (`playwright.config.ts`, uses the installed Chrome).

## Environment
Requires `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` in `.env` (see `supabase/config.toml` for the linked project id).
