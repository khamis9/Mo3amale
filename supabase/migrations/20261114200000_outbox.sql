-- =============================================================================
-- The outbox: every message Barry releases, and the only path to release one.
--
-- begin_send(approval_id, channel): uses the approval through the existing
-- execute_approved_action() (approved, unused, exactly the approved payload) and
-- records the message as 'sending', in ONE transaction. No message can leave
-- without a row, and no approval can be used twice.
-- finish_send(message_id, status, ...): settles a 'sending' row once, as 'sent'
-- or 'failed'. A row left 'sending' means the outcome is unknown, never "sent".
--
-- The agent has no direct insert/update grant on messages: only these two
-- functions (security definer, agent-only) write it. The approval lock in
-- 20261114000000_init_paralegal_lock.sql is unchanged.
-- =============================================================================

create table public.messages (
  id                  uuid primary key default gen_random_uuid(),
  case_id             uuid not null references public.cases (id) on delete restrict,
  approval_id         uuid not null unique references public.approvals (id) on delete restrict,
  direction           text not null default 'out' check (direction = 'out'),
  channel             text not null check (channel ~ '^[a-z_]{1,32}$'),
  recipient           text not null,
  subject             text not null,
  body                text not null,
  status              text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  provider_message_id text,
  error               text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz
);

create index on public.messages (case_id, created_at);

create function public.begin_send(p_approval_id uuid, p_channel text)
returns table (message_id uuid, payload jsonb)
language plpgsql security definer set search_path = '' as $$
declare
  v_action  public.approval_action;
  v_result  jsonb;
  v_case    uuid;
  v_payload jsonb;
  v_id      uuid;
begin
  if not private.is_agent() then
    raise exception 'OUTBOX: only the agent releases messages';
  end if;
  -- Check the kind first, so a wrong approval is never used up.
  select a.action into v_action from public.approvals a where a.id = p_approval_id;
  if not found then
    raise exception 'OUTBOX: approval % not found', p_approval_id;
  end if;
  if v_action <> 'send_message' then
    raise exception 'OUTBOX: approval % is not a send_message approval', p_approval_id;
  end if;

  -- The lock: raises unless approved and unused; marks it used.
  v_result := public.execute_approved_action(p_approval_id);
  v_case := (v_result ->> 'case_id')::uuid;
  v_payload := v_result -> 'message';
  if coalesce(v_payload ->> 'recipient', '') = '' or coalesce(v_payload ->> 'subject', '') = ''
     or coalesce(v_payload ->> 'body', '') = '' then
    raise exception 'OUTBOX: approval % has no recipient, subject or body', p_approval_id;
  end if;

  insert into public.messages (case_id, approval_id, channel, recipient, subject, body)
  values (v_case, p_approval_id, p_channel, v_payload ->> 'recipient', v_payload ->> 'subject', v_payload ->> 'body')
  returning id into v_id;
  perform private.audit(v_case, 'message_released',
    jsonb_build_object('message_id', v_id, 'approval_id', p_approval_id, 'channel', p_channel));

  message_id := v_id;
  payload := v_payload;
  return next;
end $$;

create function public.finish_send(p_message_id uuid, p_status text, p_provider_message_id text, p_error text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.messages;
begin
  if not private.is_agent() then
    raise exception 'OUTBOX: only the agent settles messages';
  end if;
  if p_status not in ('sent', 'failed') then
    raise exception 'OUTBOX: invalid status %', p_status;
  end if;
  select * into m from public.messages where id = p_message_id for update;
  if not found then
    raise exception 'OUTBOX: message % not found', p_message_id;
  end if;
  if m.status <> 'sending' then
    raise exception 'OUTBOX: message % was already %', m.id, m.status;
  end if;
  update public.messages
     set status = p_status,
         provider_message_id = p_provider_message_id,
         error = p_error,
         sent_at = case when p_status = 'sent' then now() else null end
   where id = m.id;
  perform private.audit(m.case_id, 'message_' || p_status,
    jsonb_build_object('message_id', m.id, 'approval_id', m.approval_id, 'error', p_error));
end $$;

revoke all on public.messages from anon, authenticated, service_role;
grant select on public.messages to service_role, authenticated;

revoke all on function public.begin_send(uuid, text) from public, anon, authenticated;
revoke all on function public.finish_send(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.begin_send(uuid, text) to service_role;
grant execute on function public.finish_send(uuid, text, text, text) to service_role;

alter table public.messages enable row level security;
create policy messages_read on public.messages for select to authenticated using (private.is_paralegal());
