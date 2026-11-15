# Mo3amale: AlphaHack paralegal agent
@AGENTS.md
@CONVENTIONS.md
Takes one client case (a mo3amle: a paperwork transaction at a law office in Lebanon) from the morning queue to a verified archive. The mo3amle is NOT chosen yet: never hardcode one; read it from /config.

## Stack
Next.js 16 (App Router, TS), React 19, Tailwind + shadcn/ui (Radix) with lucide-react icons (no other UI library), Supabase (Postgres, Auth, Storage). Tests: node:test + pg.

## Lanes
- Hussein: /supabase, /lib (all of it), /tests, /config, /cases, /scripts, /docs
- Builder 2: /app (UI only). Don't edit another lane's folders without asking.

## Rules
1. Approval gate in code: irreversible actions (send message, record payment, archive, complete) run ONLY via `execute_approved_action(approval_id)`. The lock lives in Postgres (supabase/migrations); never bypass or weaken it, and never rely on a prompt for it.
2. No keys in code. Secrets live only in .env.local (gitignored). SUPABASE_SERVICE_ROLE_KEY is server-only, read only in lib/supabase/server.ts; never print or log env values.
3. Fake data only. Every case/document is labeled FAKE (`is_fake` CHECK). Never invent real fees.
4. Log tokens per run: every agent run writes a `runs` row (model, tokens in/out, cost, minutes).
5. Consistent is not authentic: matching values never mark anything verified. Only a signed-in paralegal verifies fields and payments.
6. audit_events is append-only. Schema changes go in a NEW migration file; never edit an applied one.

Commands: `npm run dev` | `npm run typecheck` | `npm run lint` | `npm test` (needs SUPABASE_DB_URL)

## UI (Hussein)
- Style: "Calm legal minimal". LIGHT MODE ONLY: never add dark variants (`dark:` is disabled in app/globals.css).
- Tokens (app/globals.css, used as Tailwind utilities): paper, paper-deep, surface, ink, ink-muted, line, line-strong, crimson, crimson-hover; semantic danger/warn/ok/lawyer/barry, each with a `-tint`; barry-fill (avatar only); shadow-float (floating layers only).
- Crimson = primary actions, BLOCKED and the logo mark only. Ink is also a surface (top bar, secondary button). Barry colours = Barry only, and they are cedar green (#0B7A3E text, #E7F4EC tint, #00A651 tree graphic only); amber is only for the warning variant. Barry is a friendly paper character (inline SVG in BarryAvatar). All text pairs meet WCAG AA; focus uses the global :focus-visible outline (paper-coloured inside `.on-ink`).
- No small label above a title: status and case references go under it. IssueCard and PageHeader take their direction from the title.
- Components: restyled shadcn/ui in /components/ui; product components in /components/mo3amala. Living style guide: /design.
- dir="auto" on every element that holds user or Barry content (Input does it by default). UI chrome is English by default; the workspace has an English/Arabic switch (strings in components/mo3amala/i18n.tsx, Arabic sets html dir="rtl"). Barry's and the documents' own words are never machine-translated.
- Fonts: Inter (Latin) + IBM Plex Sans Arabic (Arabic) via next/font; stack order lives in globals.css. Newsreader (`font-display`, components/mo3amala/fonts.ts) for case titles and the verdict title only.
- Case workspace: /cases and /cases/[id] read through /lib/queries with the browser anon client + the paralegal session (RLS), live via Supabase Realtime. Document previews use short-lived signed URLs from the private bucket only, never public URLs or raw paths. `NEXT_PUBLIC_DEMO_FIXTURES=1` shows one FAKE case when the tables are empty. BriefPane and ChatPane are placeholders for later tasks.
- Brief (middle pane): BriefPane reads briefs.body through /lib/queries/brief.ts and validates it with the zod schema in /lib/queries/brief-types.ts. THE CITATION RULE lives in /lib/queries/brief-rules.ts and is enforced in the UI: a legal statement shows only when every article citation has verified = true, and a case fact only with a verified document citation; otherwise UnverifiedNote replaces it. Fixtures use fictional "Sample Code" articles only; real law text comes only from the database. Route labels are plain text, never buttons.
