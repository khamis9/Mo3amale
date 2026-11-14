-- Additive telemetry only. Existing approval/verification locks are unchanged.
alter table public.runs alter column cost_usd drop not null;
alter table public.runs alter column cost_usd drop default;
alter table public.runs add column run_status text not null default 'legacy'
  check (run_status in ('legacy', 'running', 'review_required', 'needs_clarification', 'blocked', 'failed'));
alter table public.runs alter column run_status set default 'running';
alter table public.runs add column usage_status text not null default 'unknown'
  check (usage_status in ('known', 'partial', 'unknown'));
alter table public.runs add column billing_mode text not null default 'unknown'
  check (billing_mode in ('free_tier', 'unknown'));
alter table public.runs add column net_cost_usd numeric(12,6) check (net_cost_usd >= 0);
alter table public.runs add column config_version text;
alter table public.runs add column result jsonb;

create table public.run_calls (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs(id) on delete restrict,
  stage text not null,
  model text not null,
  provider text not null,
  input_sha256 text not null check (input_sha256 ~ '^[0-9a-f]{64}$'),
  pricing_version text not null,
  call_status text not null default 'started' check (call_status in ('started','succeeded','failed','unknown')),
  tokens_in integer check (tokens_in >= 0),
  tokens_out integer check (tokens_out >= 0),
  cost_usd numeric(12,6) check (cost_usd >= 0),
  net_cost_usd numeric(12,6) check (net_cost_usd >= 0),
  error_code text,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);
create index on public.run_calls(run_id);
alter table public.run_calls enable row level security;
revoke all on public.run_calls from anon, authenticated, service_role;
grant select, insert on public.run_calls to service_role;
grant update (model, call_status, tokens_in, tokens_out, cost_usd, net_cost_usd, error_code, ended_at)
  on public.run_calls to service_role;
grant select on public.run_calls to authenticated;
create policy run_calls_paralegal_read on public.run_calls for select to authenticated
  using (private.is_paralegal());
grant update (run_status, usage_status, billing_mode, net_cost_usd, config_version, result)
  on public.runs to service_role;
