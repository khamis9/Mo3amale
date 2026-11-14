-- Restored from the existing hosted migration history (version 20261114010000).
-- Append-only for the agent; readable by signed-in paralegals.
create table public.stage_results (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete restrict,
  run_id uuid not null references public.runs(id) on delete restrict,
  stage text not null,
  status text not null check (status in ('done', 'stub', 'failed')),
  data jsonb not null default '{}',
  error text,
  created_at timestamptz not null default now()
);
create index on public.stage_results(case_id, created_at);
revoke all on public.stage_results from anon, authenticated, service_role;
grant select, insert on public.stage_results to service_role;
grant select on public.stage_results to authenticated;
alter table public.stage_results enable row level security;
create policy stage_results_read on public.stage_results for select to authenticated
  using (private.is_paralegal());
