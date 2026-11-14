# Mo3amale: AlphaHack paralegal agent
@AGENTS.md
@CONVENTIONS.md
Takes one client case (a mo3amle: a paperwork transaction at a law office in Lebanon) from the morning queue to a verified archive. The mo3amle is NOT chosen yet: never hardcode one; read it from /config.

## Stack
Next.js 16 (App Router, TS), React 19, Tailwind only (no other UI library), Supabase (Postgres, Auth, Storage). Tests: node:test + pg.

## Lanes
- Hussein: /supabase, /lib/agent, /lib/tools, /lib/supabase, /tests, /config, /cases
- Builder 2: /app (UI only). Don't edit another lane's folders without asking.

## Rules
1. Approval gate in code: irreversible actions (send message, record payment, archive, complete) run ONLY via `execute_approved_action(approval_id)`. The lock lives in Postgres (supabase/migrations); never bypass or weaken it, and never rely on a prompt for it.
2. No keys in code. Secrets live only in .env.local (gitignored). SUPABASE_SERVICE_ROLE_KEY is server-only, read only in lib/supabase/server.ts; never print or log env values.
3. Fake data only. Every case/document is labeled FAKE (`is_fake` CHECK). Never invent real fees.
4. Log tokens per run: every agent run writes a `runs` row (model, tokens in/out, cost, minutes).
5. Consistent is not authentic: matching values never mark anything verified. Only a signed-in paralegal verifies fields and payments.
6. audit_events is append-only. Schema changes go in a NEW migration file; never edit an applied one.

Commands: `npm run dev` | `npm run typecheck` | `npm run lint` | `npm test` (needs SUPABASE_DB_URL)
