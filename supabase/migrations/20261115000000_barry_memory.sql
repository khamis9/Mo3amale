-- =============================================================================
-- Barry's memory of a matter.
--
-- barry_messages: the conversation on a case, one row per turn (the lawyer's request,
-- Barry's answer). detail holds what the workspace shows with an answer (steps,
-- citations, drafts). case_memory: what Barry chose to remember about the matter
-- (facts, decisions, open questions, notes), optionally dated and quoted from a document.
--
-- Both are append-only for the agent (insert + select) and readable by paralegals.
-- A row's run and document must belong to its own case. No lock column is touched.
-- =============================================================================

create table public.barry_messages (
  id         uuid primary key default gen_random_uuid(),
  case_id    uuid not null references public.cases (id) on delete restrict,
  run_id     uuid references public.runs (id) on delete restrict,
  role       text not null check (role in ('lawyer', 'barry')),
  body       text not null check (length(body) between 1 and 10000),
  detail     jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  author_id  uuid references auth.users (id),  -- the paralegal who asked; null for Barry
  created_at timestamptz not null default now()
);

create index on public.barry_messages (case_id, created_at);

create table public.case_memory (
  id             uuid primary key default gen_random_uuid(),
  case_id        uuid not null references public.cases (id) on delete restrict,
  run_id         uuid references public.runs (id) on delete restrict,
  kind           text not null check (kind in ('fact', 'decision', 'question', 'note')),
  text           text not null check (length(text) between 1 and 1000),
  event_date     date,                      -- when it happened, for the timeline
  document_id    uuid references public.documents (id) on delete restrict,
  quote          text check (length(quote) <= 500),
  quote_verified boolean not null default false,  -- the quote was found word for word: consistency, not authenticity
  created_at     timestamptz not null default now(),
  constraint case_memory_quote_has_document check (quote is null or document_id is not null)
);

create index on public.case_memory (case_id, created_at);

-- A run or document referenced by a memory row must belong to the same case.
create function private.check_same_case() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.run_id is not null and not exists (select 1 from public.runs r where r.id = new.run_id and r.case_id = new.case_id) then
    raise exception 'MEMORY: run % does not belong to case %', new.run_id, new.case_id;
  end if;
  if tg_table_name = 'case_memory' and new.document_id is not null
     and not exists (select 1 from public.documents d where d.id = new.document_id and d.case_id = new.case_id) then
    raise exception 'MEMORY: document % does not belong to case %', new.document_id, new.case_id;
  end if;
  return new;
end;
$$;

create trigger barry_messages_same_case before insert on public.barry_messages
  for each row execute function private.check_same_case();
create trigger case_memory_same_case before insert on public.case_memory
  for each row execute function private.check_same_case();

-- ---------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------
revoke all on public.barry_messages, public.case_memory from anon, authenticated, service_role;
grant select, insert on public.barry_messages, public.case_memory to service_role;  -- append-only for the agent
grant select on public.barry_messages, public.case_memory to authenticated;

alter table public.barry_messages enable row level security;
alter table public.case_memory enable row level security;

create policy barry_messages_read on public.barry_messages for select to authenticated using (private.is_paralegal());
create policy case_memory_read on public.case_memory for select to authenticated using (private.is_paralegal());
