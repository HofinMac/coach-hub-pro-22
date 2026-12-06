---
name: db-deploy
description: Apply Coach Hub database migrations and deploy edge functions to our own Supabase project with the Supabase CLI, then verify. Use after adding a migration or changing an edge function, or before merging frontend that depends on new tables/columns.
---

# DB deploy

Production Supabase project: `vgkydxpfpnajmdfazcnb` (org "Coach Hub"); the repo is linked (`supabase/.temp/`). There is no dev project yet, so every push hits real data.

## Rules
- **Ask Jiří before every hosted change** (migration push, function deploy, data write). Say in plain Czech what changes and that it is reversible/additive. The CLI also refuses hosted mutations without `--yes`.
- Read-only checks need no confirmation: `npx supabase db query --remote --read-only "<sql>"`.
- Secrets (VAPID, Resend…) are set by Jiří in the dashboard (Edge Functions → Secrets); values never go into the chat. Check names only: `npx supabase secrets list --remote=vgkydxpfpnajmdfazcnb --output-format json` (values are hashes).

## Steps
1. `npm run test` (RLS tests on PGlite) must pass.
2. Dry run: `npx supabase db push --remote --dry-run` — lists exactly the pending migrations.
3. After Jiří's OK: `npx supabase db push --remote --yes`.
4. Edge functions (only changed ones): `npx supabase functions deploy <name> --project-ref vgkydxpfpnajmdfazcnb --yes`.
5. Verify:
   - columns/tables: `npx supabase db query --remote --read-only "select column_name from information_schema.columns where table_name = '<t>'"`
   - functions: `curl -s -X POST https://vgkydxpfpnajmdfazcnb.supabase.co/functions/v1/<name> -d '{}'` (404 = not deployed; `send-push` → `{"sent":…}`; others → 401 without auth)
   - advisors: `npx supabase db advisors --remote --yes` (read-only report)
6. Regenerate types after schema changes:
   `npx supabase gen types typescript --project-id vgkydxpfpnajmdfazcnb --schema public > src/integrations/supabase/types.ts`
7. Only then merge the frontend that depends on it (Jiří merges the PR; production deploys from `main` via Vercel).
