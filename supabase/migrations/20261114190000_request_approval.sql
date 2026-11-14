-- =============================================================================
-- request_approval(): how the agent files an irreversible action for a human.
--
-- It only ever INSERTs a pending approval, so the approvals_guard trigger and
-- execute_approved_action() in the init migration keep full control: a human
-- decides, the approval is used once, and what runs is exactly this payload.
--
-- Re-running a case must not flood the lawyer's queue: an identical request that
-- is still open (pending, or approved but not yet used) is returned instead of
-- duplicated. A rejected or used one is not reused: asking again is a new request.
--
-- Security invoker: runs with the agent's own insert/select grants. No lock column
-- is touched and no existing function changes.
-- =============================================================================

create function public.request_approval(
  p_case_id uuid,
  p_action  public.approval_action,
  p_summary text,
  p_payload jsonb
) returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Serialise requests per case so two concurrent runs cannot both insert.
  perform pg_advisory_xact_lock(hashtextextended('approval:' || p_case_id::text, 0));

  select a.id into v_id
    from public.approvals a
   where a.case_id = p_case_id
     and a.action = p_action
     and a.payload = p_payload
     and a.consumed_at is null
     and a.status in ('pending', 'approved')
   order by a.requested_at
   limit 1;
  if found then
    return v_id;
  end if;

  insert into public.approvals (case_id, action, summary, payload)
  values (p_case_id, p_action, p_summary, p_payload)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.request_approval(uuid, public.approval_action, text, jsonb) from public, anon, authenticated;
grant execute on function public.request_approval(uuid, public.approval_action, text, jsonb) to service_role;
