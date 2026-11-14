-- =============================================================================
-- FAKE seed data. Nothing here is a real person, case, or fee.
-- Run as the database owner (Supabase SQL editor) after the migration.
-- Idempotent: safe to run twice.
-- =============================================================================

-- Demo paralegal (Supabase Auth user). CHANGE THE PASSWORD after seeding
-- (Dashboard > Authentication > Users) if this project is reachable by others.
do $$
declare
  v_id    uuid := 'a11ce000-0000-4000-8000-000000000001';
  v_email text := 'paralegal.demo@example.com';
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt('FAKE-demo-password-change-me', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{"display_name":"FAKE Demo Paralegal"}',
    now(), now(), '', '', '', ''
  ) on conflict (id) do nothing;

  insert into auth.identities (
    id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  ) on conflict (provider_id, provider) do nothing;

  insert into public.paralegals (user_id, display_name)
  values (v_id, 'FAKE Demo Paralegal')
  on conflict (user_id) do nothing;
end $$;

-- Three FAKE cases in the morning queue. mo3amle_type is null: not chosen yet.
insert into public.cases (reference, client_name, summary, status, is_fake) values
  ('FAKE-0001', 'FAKE Client A (test data)', 'FAKE case. Mo3amle type not chosen yet.', 'QUEUED', true),
  ('FAKE-0002', 'FAKE Client B (test data)', 'FAKE case. Mo3amle type not chosen yet.', 'QUEUED', true),
  ('FAKE-0003', 'FAKE Client C (test data)', 'FAKE case. Mo3amle type not chosen yet.', 'QUEUED', true)
on conflict (reference) do nothing;
