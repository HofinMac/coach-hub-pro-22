# Coach Hub

Platforma pro osobní trenéry: správa klientů, tréninkové plány, rezervace, zprávy, balíčky a platby, partnerský program. Trenér a klient mají každý vlastní rozhraní (`/dashboard`, `/klient`).

- Produkce: https://coach-hub-pro-22.vercel.app
- Stack: Vite + React + TypeScript, shadcn-ui + Tailwind, TanStack Query, Supabase (Postgres, Auth, Storage, Edge Functions), PWA
- Databáze, přihlašování, soubory a funkce: vlastní projekt Supabase `vgkydxpfpnajmdfazcnb` (od 4. 12. 2026, dříve Lovable Cloud).

## Lokální vývoj

```sh
npm install
cp .env.example .env   # doplňte hodnoty Supabase projektu
npm run dev            # http://localhost:8080
```

| Příkaz | Co dělá |
| --- | --- |
| `npm run build` | produkční build |
| `npm run lint` | ESLint |
| `npm run test` | Vitest (unit + RLS testy databáze) |
| `npm run dev:mock` | aplikace na vymyšlených datech, bez přihlášení |
| `npx playwright test` | E2E kontrola hlavních obrazovek |

## Databáze

Migrace jsou v `supabase/migrations/` a nasazují se Supabase CLI (`npx supabase db push --remote`), vždy až po testech a se souhlasem vlastníka. Po změně schématu se přegenerují typy `src/integrations/supabase/types.ts` (`npx supabase gen types …`). Postup popisuje skill `/db-deploy` v `.claude/skills/`.

## Struktura

- `src/App.tsx` — všechny routy; trenérské a klientské stránky hlídá `RoleGuard`
- `src/pages/` — trenérské stránky, `src/pages/client/` — klientské, `src/pages/admin/` — administrace partnerského programu
- `src/lib/partner-engine.ts` — vyhodnocování pravidel kampaní
- `supabase/functions/send-invite` — e-mail s pozvánkou klienta (Resend)

Podrobnosti pro vývoj s Claude Code jsou v `CLAUDE.md`.
