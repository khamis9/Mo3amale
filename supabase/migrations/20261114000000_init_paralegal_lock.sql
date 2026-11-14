-- =============================================================================
-- AlphaHack paralegal agent: core schema + human-approval lock.
--
-- The lock is enforced HERE, in Postgres, not in prompts or app code.
-- Two layers, so that one mistake does not open the gate:
--   1. Privileges: API roles (anon, authenticated, service_role = the agent)
--      cannot write lock columns directly; they must call the SECURITY DEFINER
--      functions below.
--   2. Triggers: fire for every role (including service_role, which bypasses
--      RLS, and the table owner) and re-check the invariants.
--
-- Identities:
--   agent      = server code using the service-role key (JWT role 'service_role')
--   paralegal  = signed-in Supabase Auth user listed in public.paralegals
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.case_status as enum (
  'QUEUED', 'REVIEWING', 'NEEDS_CLARIFICATION', 'READY_TO_DRAFT',
  'AWAITING_APPROVAL', 'AWAITING_PAYMENT', 'ARCHIVING', 'COMPLETED', 'BLOCKED'
);
create type public.approval_status as enum ('pending', 'approved', 'rejected');
create type public.approval_action as enum ('send_message', 'record_payment', 'archive', 'complete');
create type public.payment_verification as enum ('unpaid', 'recorded', 'verified', 'rejected');

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

-- Who may approve/reject and verify. Writable only by the database owner
-- (migrations / seed), never by the agent.
create table public.paralegals (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at   timestamptz not null default now()
);

create table public.cases (
  id                  uuid primary key default gen_random_uuid(),
  reference           text not null unique,
  client_name         text not null,
  mo3amle_type        text,            -- key into /config/mo3amle.<key>.json; null until chosen
  summary             text,
  status              public.case_status not null default 'QUEUED',
  is_fake             boolean not null default true,
  archive_path        text,            -- set only by record_archive_readback()
  archive_sha256      text,            -- hash read BACK from storage, not the hash we meant to write
  archive_readback_at timestamptz,
  completed_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint cases_fake_data_only check (is_fake)
);

create table public.documents (
  id           uuid primary key default gen_random_uuid(),
  case_id      uuid not null references public.cases (id) on delete restrict,
  kind         text not null,          -- matches required_documents[].kind in config
  file_name    text,
  storage_path text,                   -- object path in the private 'case-files' bucket
  mime_type    text,
  sha256       text,
  is_fake      boolean not null default true,
  created_at   timestamptz not null default now(),
  constraint documents_fake_data_only check (is_fake)
);

create table public.case_fields (
  id                 uuid primary key default gen_random_uuid(),
  case_id            uuid not null references public.cases (id) on delete restrict,
  field_key          text not null,    -- matches output_form.fields[].key in config
  value              text,
  source_document_id uuid references public.documents (id) on delete restrict,
  confidence         numeric(4, 3) check (confidence between 0 and 1),
  verified           boolean not null default false,
  verified_by        uuid references auth.users (id),
  verified_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (case_id, field_key)
);

create table public.approvals (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references public.cases (id) on delete restrict,
  action        public.approval_action not null,
  summary       text not null,                    -- what the human is approving, in plain words
  payload       jsonb not null default '{}',      -- the exact thing that will be executed
  status        public.approval_status not null default 'pending',
  requested_by  text not null default 'agent',    -- stamped by trigger
  requested_at  timestamptz not null default now(),
  decided_by    uuid references auth.users (id),  -- stamped by trigger from auth.uid()
  decided_at    timestamptz,
  decision_note text,
  consumed_at   timestamptz                       -- an approval authorizes ONE execution
);

create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  case_id             uuid not null references public.cases (id) on delete restrict,
  required_amount     numeric(14, 2) not null check (required_amount >= 0),
  paid_amount         numeric(14, 2) check (paid_amount >= 0),
  currency            text not null,
  receipt_reference   text,
  verification_status public.payment_verification not null default 'unpaid',
  recorded_at         timestamptz,
  verified_by         uuid references auth.users (id),
  verified_at         timestamptz,
  created_at          timestamptz not null default now()
);

create table public.audit_events (
  id         bigint generated always as identity primary key,
  case_id    uuid references public.cases (id) on delete restrict,
  actor      text not null default 'unknown',  -- stamped by trigger; cannot be spoofed
  event_type text not null,
  detail     jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.runs (
  id         uuid primary key default gen_random_uuid(),
  case_id    uuid references public.cases (id) on delete restrict,
  model      text not null,
  tokens_in  integer not null default 0 check (tokens_in >= 0),
  tokens_out integer not null default 0 check (tokens_out >= 0),
  cost_usd   numeric(12, 6) not null default 0 check (cost_usd >= 0),
  minutes    numeric(10, 2) not null default 0 check (minutes >= 0),
  started_at timestamptz not null default now(),
  ended_at   timestamptz
);

create index on public.cases (status);
create index on public.documents (case_id);
create index on public.case_fields (case_id);
create index on public.approvals (case_id, action, status);
create index on public.payments (case_id);
create index on public.audit_events (case_id, created_at);
create index on public.runs (case_id);

-- -----------------------------------------------------------------------------
-- Identity helpers
-- -----------------------------------------------------------------------------
create function private.jwt_role() returns text
language sql stable set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
$$;

create function private.is_agent() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(private.jwt_role() = 'service_role', false)
$$;

create function private.is_paralegal() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
     and exists (select 1 from public.paralegals p where p.user_id = auth.uid())
$$;

create function private.current_actor() returns text
language sql stable set search_path = '' as $$
  select case
    when auth.uid() is not null then 'user:' || auth.uid()::text
    when private.is_agent()     then 'agent'
    else 'db:' || session_user
  end
$$;

create function private.audit(p_case_id uuid, p_event text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (case_id, event_type, detail) values (p_case_id, p_event, p_detail)
$$;

-- -----------------------------------------------------------------------------
-- Trigger guards (fire for every role)
-- -----------------------------------------------------------------------------

-- audit_events: append-only.
create function private.guard_audit_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.actor := private.current_actor();
    new.created_at := now();
    return new;
  end if;
  raise exception 'LOCK: audit_events is append-only (% blocked)', tg_op;
end $$;

create trigger audit_events_stamp before insert on public.audit_events
  for each row execute function private.guard_audit_events();
create trigger audit_events_no_update_delete before update or delete on public.audit_events
  for each row execute function private.guard_audit_events();
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function private.guard_audit_events();

-- cases: completion gate + final state.
create function private.guard_cases() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'LOCK: cases cannot be deleted';
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'COMPLETED' or new.archive_readback_at is not null or new.completed_at is not null then
      raise exception 'LOCK: a case cannot be created completed or archived';
    end if;
    return new;
  end if;

  if old.status = 'COMPLETED' then
    raise exception 'LOCK: case % is COMPLETED and final', old.reference;
  end if;

  if new.completed_at is distinct from old.completed_at and new.status <> 'COMPLETED' then
    raise exception 'LOCK: completed_at is set only on completion';
  end if;

  if new.status = 'COMPLETED' then
    if not exists (
      select 1 from public.payments p
      where p.case_id = new.id
        and p.verification_status = 'verified'
        and p.paid_amount >= p.required_amount
    ) then
      raise exception 'LOCK: cannot complete case %: no verified payment', new.reference;
    end if;
    if new.archive_readback_at is null or new.archive_sha256 is null then
      raise exception 'LOCK: cannot complete case %: no archive read-back recorded', new.reference;
    end if;
    if not exists (
      select 1 from public.approvals a
      where a.case_id = new.id and a.action = 'complete' and a.status = 'approved'
    ) then
      raise exception 'LOCK: cannot complete case %: no approved "complete" approval', new.reference;
    end if;
    new.completed_at := now();
  end if;

  new.updated_at := now();
  if new.status is distinct from old.status then
    perform private.audit(new.id, 'status_changed',
      jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  return new;
end $$;

create trigger cases_guard before insert or update or delete on public.cases
  for each row execute function private.guard_cases();

-- approvals: created pending; decided only by a paralegal; immutable request; single use.
create function private.guard_approvals() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'LOCK: approvals cannot be deleted';
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.decided_by is not null or new.decided_at is not null
       or new.consumed_at is not null then
      raise exception 'LOCK: approvals must be created as pending';
    end if;
    new.requested_by := private.current_actor();
    new.requested_at := now();
    perform private.audit(new.case_id, 'approval_requested',
      jsonb_build_object('approval_id', new.id, 'action', new.action));
    return new;
  end if;

  if new.id <> old.id or new.case_id <> old.case_id or new.action <> old.action
     or new.summary <> old.summary or new.payload <> old.payload
     or new.requested_by <> old.requested_by or new.requested_at <> old.requested_at then
    raise exception 'LOCK: an approval request cannot be edited after it is created';
  end if;

  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'LOCK: approval % was already %', old.id, old.status;
    end if;
    if new.status not in ('approved', 'rejected') then
      raise exception 'LOCK: invalid approval decision %', new.status;
    end if;
    if not private.is_paralegal() then
      raise exception 'LOCK: only a signed-in paralegal can approve or reject';
    end if;
    new.decided_by := auth.uid();
    new.decided_at := now();
    perform private.audit(new.case_id, 'approval_' || new.status::text,
      jsonb_build_object('approval_id', new.id, 'action', new.action, 'note', new.decision_note));
  elsif new.decided_by is distinct from old.decided_by
     or new.decided_at is distinct from old.decided_at
     or new.decision_note is distinct from old.decision_note then
    raise exception 'LOCK: decision fields change only with the decision';
  end if;

  if new.consumed_at is distinct from old.consumed_at then
    if old.consumed_at is not null then
      raise exception 'LOCK: approval % was already used', old.id;
    end if;
    if coalesce(current_setting('app.consuming_approval', true), '') <> old.id::text then
      raise exception 'LOCK: approvals are used only through execute_approved_action()';
    end if;
  end if;
  return new;
end $$;

create trigger approvals_guard before insert or update or delete on public.approvals
  for each row execute function private.guard_approvals();

-- payments: created unpaid; recorded through the gate; verified only by a paralegal.
create function private.guard_payments() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'LOCK: payments cannot be deleted';
  end if;

  if tg_op = 'INSERT' then
    if new.verification_status <> 'unpaid' or new.paid_amount is not null
       or new.receipt_reference is not null or new.recorded_at is not null
       or new.verified_by is not null or new.verified_at is not null then
      raise exception 'LOCK: payments must be created unpaid';
    end if;
    return new;
  end if;

  if new.case_id <> old.case_id or new.required_amount <> old.required_amount
     or new.currency <> old.currency then
    raise exception 'LOCK: payment requirement cannot be edited';
  end if;

  if new.verification_status is distinct from old.verification_status then
    if new.verification_status = 'recorded' and old.verification_status <> 'unpaid' then
      raise exception 'LOCK: payment % already recorded', old.id;
    end if;
    if new.verification_status in ('verified', 'rejected') then
      if old.verification_status <> 'recorded' then
        raise exception 'LOCK: only a recorded payment can be verified or rejected';
      end if;
      if not private.is_paralegal() then
        raise exception 'LOCK: only a signed-in paralegal can verify a payment';
      end if;
      new.verified_by := auth.uid();
      new.verified_at := now();
    end if;
    if new.verification_status = 'unpaid' then
      raise exception 'LOCK: a payment cannot go back to unpaid';
    end if;
  elsif old.verification_status in ('verified', 'rejected') then
    raise exception 'LOCK: payment % is final', old.id;
  end if;
  return new;
end $$;

create trigger payments_guard before insert or update or delete on public.payments
  for each row execute function private.guard_payments();

-- case_fields: matching values never self-verify; only a paralegal sets verified.
create function private.guard_case_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.updated_at := now();
    -- A changed value invalidates a previous verification unless a paralegal re-verifies.
    if new.value is distinct from old.value and new.verified and not private.is_paralegal() then
      new.verified := false;
    end if;
  end if;

  if new.verified and (tg_op = 'INSERT' or not old.verified or new.value is distinct from old.value) then
    if not private.is_paralegal() then
      raise exception 'LOCK: only a signed-in paralegal can mark a field verified';
    end if;
    new.verified_by := auth.uid();
    new.verified_at := now();
  elsif not new.verified then
    new.verified_by := null;
    new.verified_at := null;
  else
    new.verified_by := old.verified_by;
    new.verified_at := old.verified_at;
  end if;
  return new;
end $$;

create trigger case_fields_guard before insert or update on public.case_fields
  for each row execute function private.guard_case_fields();

-- -----------------------------------------------------------------------------
-- Gate functions (the ONLY way to perform irreversible actions)
-- -----------------------------------------------------------------------------

-- Marks an approved, unused approval as used. Raises otherwise.
create function private.consume_approval(p_approval_id uuid)
returns public.approvals
language plpgsql security definer set search_path = '' as $$
declare
  a public.approvals;
begin
  select * into a from public.approvals where id = p_approval_id for update;
  if not found then
    raise exception 'LOCK: approval % not found', p_approval_id;
  end if;
  if a.status <> 'approved' then
    raise exception 'LOCK: approval % is %, not approved', a.id, a.status;
  end if;
  if a.consumed_at is not null then
    raise exception 'LOCK: approval % was already used', a.id;
  end if;
  perform set_config('app.consuming_approval', a.id::text, true);
  update public.approvals set consumed_at = now() where id = a.id returning * into a;
  perform set_config('app.consuming_approval', '', true);
  return a;
end $$;

-- Single entry point for irreversible actions. Parameters come from the
-- APPROVED payload, so what runs is exactly what the paralegal saw.
--   send_message   -> returns the approved message; caller sends it afterwards
--   archive        -> returns {archive_path, sha256}; caller writes, reads back,
--                     then calls record_archive_readback()
--   record_payment -> payload {payment_id, paid_amount, receipt_reference}
--   complete       -> sets COMPLETED (cases trigger re-checks all conditions)
create function public.execute_approved_action(p_approval_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.approvals;
  p public.payments;
  result jsonb;
begin
  if not (private.is_agent() or private.is_paralegal()) then
    raise exception 'LOCK: only the agent or a paralegal may execute approved actions';
  end if;

  a := private.consume_approval(p_approval_id);

  case a.action
    when 'send_message' then
      result := jsonb_build_object('action', 'send_message', 'case_id', a.case_id, 'message', a.payload);

    when 'archive' then
      if coalesce(a.payload ->> 'archive_path', '') = '' or coalesce(a.payload ->> 'sha256', '') = '' then
        raise exception 'LOCK: archive approval payload must include archive_path and sha256';
      end if;
      update public.cases set status = 'ARCHIVING' where id = a.case_id and status <> 'ARCHIVING';
      result := jsonb_build_object('action', 'archive', 'case_id', a.case_id,
        'archive_path', a.payload ->> 'archive_path', 'sha256', a.payload ->> 'sha256');

    when 'record_payment' then
      if coalesce(a.payload ->> 'payment_id', '') = '' or a.payload ->> 'paid_amount' is null
         or coalesce(a.payload ->> 'receipt_reference', '') = '' then
        raise exception 'LOCK: payment approval payload must include payment_id, paid_amount, receipt_reference';
      end if;
      select * into p from public.payments where id = (a.payload ->> 'payment_id')::uuid for update;
      if not found or p.case_id <> a.case_id then
        raise exception 'LOCK: payment in approval % does not belong to its case', a.id;
      end if;
      update public.payments
         set paid_amount = (a.payload ->> 'paid_amount')::numeric,
             receipt_reference = a.payload ->> 'receipt_reference',
             verification_status = 'recorded',
             recorded_at = now()
       where id = p.id
      returning * into p;
      result := jsonb_build_object('action', 'record_payment', 'case_id', a.case_id,
        'payment_id', p.id, 'verification_status', p.verification_status);

    when 'complete' then
      update public.cases set status = 'COMPLETED' where id = a.case_id;
      result := jsonb_build_object('action', 'complete', 'case_id', a.case_id, 'status', 'COMPLETED');
  end case;

  perform private.audit(a.case_id, 'action_executed',
    jsonb_build_object('approval_id', a.id, 'action', a.action));
  return result;
end $$;

-- After an authorized archive write, record what was READ BACK from storage.
create function public.record_archive_readback(p_approval_id uuid, p_readback_sha256 text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  a public.approvals;
begin
  if not (private.is_agent() or private.is_paralegal()) then
    raise exception 'LOCK: only the agent or a paralegal may record an archive read-back';
  end if;
  select * into a from public.approvals where id = p_approval_id;
  if not found or a.action <> 'archive' then
    raise exception 'LOCK: % is not an archive approval', p_approval_id;
  end if;
  if a.status <> 'approved' or a.consumed_at is null then
    raise exception 'LOCK: archive was not authorized through execute_approved_action()';
  end if;
  if lower(coalesce(p_readback_sha256, '')) <> lower(a.payload ->> 'sha256') then
    raise exception 'LOCK: archive read-back does not match the approved file';
  end if;
  update public.cases
     set archive_path = a.payload ->> 'archive_path',
         archive_sha256 = lower(p_readback_sha256),
         archive_readback_at = now()
   where id = a.case_id;
  perform private.audit(a.case_id, 'archive_readback_recorded',
    jsonb_build_object('approval_id', a.id, 'archive_path', a.payload ->> 'archive_path'));
end $$;

-- A human checks the receipt. Consistent amounts are not proof of authenticity.
create function public.verify_payment(p_payment_id uuid, p_verified boolean, p_note text default null)
returns public.payment_verification
language plpgsql security definer set search_path = '' as $$
declare
  p public.payments;
begin
  if not private.is_paralegal() then
    raise exception 'LOCK: only a signed-in paralegal can verify a payment';
  end if;
  select * into p from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment % not found', p_payment_id;
  end if;
  if p_verified and p.paid_amount < p.required_amount then
    raise exception 'LOCK: paid amount is below the required amount';
  end if;
  update public.payments
     set verification_status = case when p_verified then 'verified' else 'rejected' end::public.payment_verification
   where id = p.id
  returning * into p;
  perform private.audit(p.case_id, 'payment_' || p.verification_status::text,
    jsonb_build_object('payment_id', p.id, 'note', p_note));
  return p.verification_status;
end $$;

-- Reversible status moves. COMPLETED is reachable only via execute_approved_action().
create function public.advance_case(p_case_id uuid, p_status public.case_status)
returns public.case_status
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.is_agent() or private.is_paralegal()) then
    raise exception 'LOCK: only the agent or a paralegal may change case status';
  end if;
  if p_status = 'COMPLETED' then
    raise exception 'LOCK: COMPLETED requires execute_approved_action() with an approved "complete" approval';
  end if;
  update public.cases set status = p_status where id = p_case_id;
  if not found then
    raise exception 'case % not found', p_case_id;
  end if;
  return p_status;
end $$;

-- -----------------------------------------------------------------------------
-- Privileges (layer 1). Supabase grants ALL to API roles by default; undo that.
-- -----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all functions in schema private from public, anon, authenticated, service_role;
grant execute on function private.is_paralegal() to authenticated, service_role;

revoke all on function public.execute_approved_action(uuid) from public, anon, authenticated, service_role;
revoke all on function public.record_archive_readback(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.verify_payment(uuid, boolean, text) from public, anon, authenticated, service_role;
revoke all on function public.advance_case(uuid, public.case_status) from public, anon, authenticated, service_role;
grant execute on function public.execute_approved_action(uuid) to service_role, authenticated;
grant execute on function public.record_archive_readback(uuid, text) to service_role, authenticated;
grant execute on function public.advance_case(uuid, public.case_status) to service_role, authenticated;
grant execute on function public.verify_payment(uuid, boolean, text) to authenticated;

-- Agent (service_role): read everything, insert work items, edit only non-lock columns.
grant select on all tables in schema public to service_role;
grant insert on public.cases, public.documents, public.case_fields, public.approvals,
                public.payments, public.audit_events, public.runs to service_role;
grant update (client_name, mo3amle_type, summary) on public.cases to service_role;
grant update (kind, file_name, storage_path, mime_type, sha256) on public.documents to service_role;
grant update (value, source_document_id, confidence) on public.case_fields to service_role;
grant update (tokens_in, tokens_out, cost_usd, minutes, ended_at) on public.runs to service_role;
-- No UPDATE on approvals/payments/audit_events, no DELETE or TRUNCATE anywhere.

-- Paralegal (authenticated + RLS): read, decide approvals, verify fields.
grant select on all tables in schema public to authenticated;
grant update (status, decision_note) on public.approvals to authenticated;
grant update (value, verified) on public.case_fields to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.paralegals   enable row level security;
alter table public.cases        enable row level security;
alter table public.documents    enable row level security;
alter table public.case_fields  enable row level security;
alter table public.approvals    enable row level security;
alter table public.payments     enable row level security;
alter table public.audit_events enable row level security;
alter table public.runs         enable row level security;

create policy paralegals_read on public.paralegals for select to authenticated
  using (user_id = auth.uid() or private.is_paralegal());
create policy cases_read on public.cases for select to authenticated using (private.is_paralegal());
create policy documents_read on public.documents for select to authenticated using (private.is_paralegal());
create policy case_fields_read on public.case_fields for select to authenticated using (private.is_paralegal());
create policy case_fields_verify on public.case_fields for update to authenticated
  using (private.is_paralegal()) with check (private.is_paralegal());
create policy approvals_read on public.approvals for select to authenticated using (private.is_paralegal());
create policy approvals_decide on public.approvals for update to authenticated
  using (private.is_paralegal() and status = 'pending') with check (private.is_paralegal());
create policy payments_read on public.payments for select to authenticated using (private.is_paralegal());
create policy audit_events_read on public.audit_events for select to authenticated using (private.is_paralegal());
create policy runs_read on public.runs for select to authenticated using (private.is_paralegal());

-- -----------------------------------------------------------------------------
-- Storage: private bucket for case files
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('case-files', 'case-files', false)
on conflict (id) do nothing;

create policy case_files_paralegal_read on storage.objects for select to authenticated
  using (bucket_id = 'case-files' and private.is_paralegal());
create policy case_files_paralegal_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'case-files' and private.is_paralegal());
