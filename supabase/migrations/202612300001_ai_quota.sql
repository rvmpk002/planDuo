create index if not exists ai_usage_user_household_created_at_idx
  on public.ai_usage (user_id, household_id, created_at);
create index if not exists ai_usage_household_month_key_idx
  on public.ai_usage (household_id, month_key);

create or replace function public.reserve_ai_request(
  p_user_id uuid,
  p_household_id uuid,
  p_provider text,
  p_model text,
  p_consent_version text,
  p_daily_cap integer,
  p_monthly_cap integer
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_usage_id uuid;
  v_month_key text;
  v_day_start timestamptz;
  v_daily_count bigint;
  v_monthly_count bigint;
begin
  if p_user_id is null or p_household_id is null
    or p_provider is null or p_provider not in ('gemini', 'groq')
    or p_model is null or length(btrim(p_model)) = 0 or length(p_model) > 120
    or p_consent_version is distinct from 'ai-education-v1'
    or p_daily_cap is null or p_daily_cap < 1 or p_daily_cap > 100
    or p_monthly_cap is null or p_monthly_cap < 1 or p_monthly_cap > 100 then
    raise exception 'Invalid AI quota reservation';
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
  v_day_start := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';

  perform pg_advisory_xact_lock(hashtextextended(
    'user:' || p_user_id::text || ':' || to_char(v_day_start at time zone 'UTC', 'YYYY-MM-DD'),
    0
  ));
  perform pg_advisory_xact_lock(hashtextextended(
    'household:' || p_household_id::text || ':' || v_month_key,
    0
  ));

  select coalesce(sum(request_count), 0)
    into v_daily_count
  from public.ai_usage
  where user_id = p_user_id
    and created_at >= v_day_start;

  select coalesce(sum(request_count), 0)
    into v_monthly_count
  from public.ai_usage
  where household_id = p_household_id
    and month_key = v_month_key;

  if v_daily_count >= p_daily_cap or v_monthly_count >= p_monthly_cap then
    return null;
  end if;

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

revoke all on function public.reserve_ai_request(uuid, uuid, text, text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.reserve_ai_request(uuid, uuid, text, text, text, integer, integer)
  to service_role;
