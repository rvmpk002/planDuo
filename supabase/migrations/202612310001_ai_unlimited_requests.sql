drop function if exists public.reserve_ai_request(uuid, uuid, text, text, text, integer, integer);

create or replace function public.reserve_ai_request(
  p_user_id uuid,
  p_household_id uuid,
  p_provider text,
  p_model text,
  p_consent_version text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_usage_id uuid;
  v_month_key text;
begin
  if p_user_id is null or p_household_id is null
    or p_provider is null or p_provider not in ('gemini', 'groq')
    or p_model is null or length(btrim(p_model)) = 0 or length(p_model) > 120
    or p_consent_version is null or length(btrim(p_consent_version)) = 0 or length(p_consent_version) > 80 then
    raise exception 'Invalid AI usage record';
  end if;

  if not exists (
    select 1 from public.household_members
    where household_id = p_household_id
      and user_id = p_user_id
      and status = 'active'
  ) then
    raise exception 'Active household membership required';
  end if;

  if not exists (
    select 1 from public.ai_consents
    where user_id = p_user_id
      and provider = p_provider
      and consent_version = p_consent_version
      and granted_at is not null
      and revoked_at is null
  ) then
    raise exception 'AI provider consent required';
  end if;

  v_month_key := to_char(now() at time zone 'UTC', 'YYYY-MM');

  insert into public.ai_usage (
    household_id,
    user_id,
    provider,
    model,
    month_key,
    request_count,
    status
  ) values (
    p_household_id,
    p_user_id,
    p_provider,
    p_model,
    v_month_key,
    1,
    'reserved'
  )
  returning id into v_usage_id;

  return v_usage_id;
end;
$$;

revoke all on function public.reserve_ai_request(uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.reserve_ai_request(uuid, uuid, text, text, text)
  to service_role;
