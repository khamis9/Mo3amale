-- =============================================================================
-- Barry's brief, its citations, and the legal library tables the workspace reads.
--
-- briefs + citations: written only through save_brief() (one transaction), one
-- new version per save, append-only for the agent (insert + select), readable by
-- paralegals. A citation may only point at a document of the brief's own case.
--
-- legal_sources + legal_articles: a read mirror of config/legal-library.json (the
-- git file stays the source of truth). The agent may load texts but can never set
-- verified_by / verified_at: only a lawyer marks a source verified (PLAN.md 7).
--
-- Adds no path to any lock column: the approval lock is unchanged.
-- =============================================================================

create table public.legal_sources (
  code         text primary key,
  title        text not null,
  number       text,
  year         integer,
  source_url   text not null check (source_url like 'https://%'),
  retrieved_at date not null,
  verified_by  uuid references auth.users (id),
  verified_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table public.legal_articles (
  id             text primary key,
  source_code    text not null references public.legal_sources (code) on delete restrict,
  article_no     text not null,
  text_ar        text,
  text_fr        text,
  text_en        text,
  effective_from date,
  effective_to   date,
  created_at     timestamptz not null default now(),
  constraint legal_articles_has_text check (coalesce(text_ar, text_fr, text_en) is not null)
);

create index on public.legal_articles (source_code);

create table public.briefs (
  id         uuid primary key default gen_random_uuid(),
  case_id    uuid not null references public.cases (id) on delete restrict,
  run_id     uuid not null references public.runs (id) on delete restrict,
  version    integer not null check (version > 0),
  body       jsonb not null check (jsonb_typeof(body) = 'object'),
  model      text,
  created_at timestamptz not null default now(),
  unique (case_id, version)
);

create table public.citations (
  id          uuid primary key default gen_random_uuid(),
  owner_type  text not null check (owner_type in ('brief', 'chat')),
  owner_id    uuid not null,              -- briefs.id or chat_messages.id (polymorphic, no FK)
  kind        text not null check (kind in ('document', 'article')),
  -- No FK yet: the library -> legal_articles sync is not built. cited_text keeps the span.
  article_id  text,
  document_id uuid references public.documents (id) on delete restrict,
  page        integer check (page > 0),
  cited_text  text not null,
  verified    boolean not null default false,  -- the citation guard's result, not a human verification
  bbox        jsonb,
  created_at  timestamptz not null default now(),
  constraint citations_target check (
    (kind = 'document' and document_id is not null and article_id is null) or
    (kind = 'article' and article_id is not null and document_id is null)
  )
);

create index on public.citations (owner_type, owner_id);

-- ---------------------------------------------------------------------------
-- save_brief: the only write path for a brief. Security invoker: runs with the
-- caller's (service_role's) insert grants, so it cannot do more than they allow.
-- ---------------------------------------------------------------------------
create function public.save_brief(
  p_case_id   uuid,
  p_run_id    uuid,
  p_body      jsonb,
  p_model     text,
  p_citations jsonb
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_brief   uuid;
  v_version integer;
  v_cite    jsonb;
begin
  if jsonb_typeof(p_citations) is distinct from 'array' then
    raise exception 'BRIEF: citations must be a JSON array';
  end if;
  if not exists (select 1 from public.runs r where r.id = p_run_id and r.case_id = p_case_id) then
    raise exception 'BRIEF: run % does not belong to case %', p_run_id, p_case_id;
  end if;

  -- Serialise saves per case so two runs never take the same version.
  perform pg_advisory_xact_lock(hashtextextended(p_case_id::text, 0));
  select coalesce(max(b.version), 0) + 1 into v_version from public.briefs b where b.case_id = p_case_id;

  insert into public.briefs (case_id, run_id, version, body, model)
  values (p_case_id, p_run_id, v_version, p_body, p_model)
  returning id into v_brief;

  for v_cite in select value from jsonb_array_elements(p_citations) loop
    if v_cite->>'document_id' is not null and not exists (
      select 1 from public.documents d where d.id = (v_cite->>'document_id')::uuid and d.case_id = p_case_id
    ) then
      raise exception 'BRIEF: citation % points at a document of another case', v_cite->>'id';
    end if;
    insert into public.citations (id, owner_type, owner_id, kind, article_id, document_id, page, cited_text, verified)
    values (
      (v_cite->>'id')::uuid, 'brief', v_brief, v_cite->>'kind', v_cite->>'article_id',
      (v_cite->>'document_id')::uuid, (v_cite->>'page')::integer, v_cite->>'cited_text',
      coalesce((v_cite->>'verified')::boolean, false)
    );
  end loop;

  return v_brief;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants and RLS
-- ---------------------------------------------------------------------------
revoke all on public.briefs, public.citations, public.legal_sources, public.legal_articles
  from anon, authenticated, service_role;

grant select, insert on public.briefs, public.citations to service_role;   -- append-only for the agent
grant select, insert on public.legal_sources, public.legal_articles to service_role;
grant update (title, number, year, source_url, retrieved_at) on public.legal_sources to service_role;
grant update (article_no, text_ar, text_fr, text_en, effective_from, effective_to) on public.legal_articles to service_role;

grant select on public.briefs, public.citations, public.legal_sources, public.legal_articles to authenticated;

revoke all on function public.save_brief(uuid, uuid, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_brief(uuid, uuid, jsonb, text, jsonb) to service_role;

alter table public.briefs enable row level security;
alter table public.citations enable row level security;
alter table public.legal_sources enable row level security;
alter table public.legal_articles enable row level security;

create policy briefs_read on public.briefs for select to authenticated using (private.is_paralegal());
create policy citations_read on public.citations for select to authenticated using (private.is_paralegal());
create policy legal_sources_read on public.legal_sources for select to authenticated using (private.is_paralegal());
create policy legal_articles_read on public.legal_articles for select to authenticated using (private.is_paralegal());
