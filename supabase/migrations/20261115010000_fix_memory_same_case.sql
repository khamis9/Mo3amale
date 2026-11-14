-- =============================================================================
-- Fix private.check_same_case() from 20261115000000_barry_memory.sql.
--
-- It read new.document_id directly. PL/pgSQL resolves that field even when the
-- table test before it is false, so every insert into barry_messages (which has
-- no document_id) failed with 'record "new" has no field "document_id"'.
-- Reading the row as jsonb works for both tables. Same rules, no new access.
-- =============================================================================

create or replace function private.check_same_case() returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_row      jsonb := to_jsonb(new);
  v_document uuid := (v_row ->> 'document_id')::uuid;  -- null for barry_messages
begin
  if new.run_id is not null and not exists (select 1 from public.runs r where r.id = new.run_id and r.case_id = new.case_id) then
    raise exception 'MEMORY: run % does not belong to case %', new.run_id, new.case_id;
  end if;
  if v_document is not null
     and not exists (select 1 from public.documents d where d.id = v_document and d.case_id = new.case_id) then
    raise exception 'MEMORY: document % does not belong to case %', v_document, new.case_id;
  end if;
  return new;
end;
$$;
