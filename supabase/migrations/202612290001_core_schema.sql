create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  locale text not null default 'es-MX',
  currency text not null default 'MXN',
  timezone text not null default 'America/Mexico_City',
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'individual' check (kind in ('individual','couple')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column current_household_id uuid references public.households(id) on delete set null;

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','member')),
  status text not null default 'active' check (status in ('active','left')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  invited_email_hash text,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  inviter_consent_at timestamptz not null,
  invitee_consent_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id),
  created_by uuid not null references auth.users(id),
  name text not null,
  kind text not null,
  opening_balance_cents bigint not null default 0,
  visibility text not null default 'private' check (visibility in ('private','shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('income','expense')),
  priority text not null check (priority in ('essential','commitment','important','optional')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  account_id uuid not null references public.accounts(id),
  created_by uuid not null references auth.users(id),
  owner_user_id uuid not null references auth.users(id),
  visibility text not null check (visibility in ('private','shared')),
  kind text not null check (kind in ('income','expense','transfer')),
  amount_cents bigint not null check (amount_cents >= 0),
  occurred_on date not null,
  due_on date,
  category_id uuid references public.categories(id),
  note text,
  status text not null default 'planned' check (status in ('planned','posted','cancelled')),
  recurrence_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recurrence_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id),
  visibility text not null check (visibility in ('private','shared')),
  amount_cents bigint not null check (amount_cents >= 0),
  kind text not null check (kind in ('income','expense')),
  cadence text not null check (cadence in ('weekly','biweekly','monthly','yearly')),
  day_rule jsonb not null default '{}'::jsonb,
  starts_on date not null,
  ends_on date,
  category_id uuid references public.categories(id),
  account_id uuid references public.accounts(id),
  next_run_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.transactions add constraint transactions_recurrence_fk
  foreign key (recurrence_id) references public.recurrence_rules(id);

create table public.debt_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id),
  entity_type text not null check (entity_type in ('debt','goal')),
  name text not null check (length(btrim(name)) between 1 and 80),
  principal_cents bigint check (principal_cents > 0),
  annual_rate_bps integer check (annual_rate_bps >= 0),
  min_payment_cents bigint check (min_payment_cents >= 0),
  due_day integer check (due_day between 1 and 31),
  target_cents bigint,
  saved_cents bigint not null default 0 check (saved_cents >= 0),
  target_date date,
  priority text check (priority is null or priority in ('essential','commitment','important','optional')),
  status text not null default 'active',
  visibility text not null check (visibility in ('private','shared')),
  check (
    (entity_type = 'debt' and principal_cents is not null and target_cents is null
      and target_date is null and priority is null and saved_cents = 0)
    or (entity_type = 'goal' and target_cents is not null and target_cents > 0 and principal_cents is null
      and annual_rate_bps is null and min_payment_cents is null and due_day is null)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.scenario_runs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  visibility text not null check (visibility in ('private','shared')),
  type text not null,
  inputs_json jsonb not null,
  result_json jsonb not null,
  engine_version text not null,
  created_at timestamptz not null default now()
);

create table public.ai_consents (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  consent_version text not null,
  granted_at timestamptz,
  revoked_at timestamptz,
  primary key (user_id, provider, consent_version)
);

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  provider text not null,
  model text not null,
  month_key text not null,
  request_count integer not null default 0,
  tokens_in integer,
  tokens_out integer,
  status text not null,
  created_at timestamptz not null default now()
);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  visibility text not null check (visibility in ('private','shared')),
  role text not null check (role in ('user','assistant')),
  redacted_text text not null,
  created_at timestamptz not null default now()
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null unique references public.households(id) on delete cascade,
  tier text not null default 'free',
  status text not null default 'inactive',
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id),
  household_id uuid references public.households(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  safe_metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index on public.household_members (user_id, status);
create index on public.transactions (household_id, occurred_on);
create index on public.transactions (household_id, due_on);
create index on public.recurrence_rules (household_id, next_run_on);
create index on public.audit_events (household_id, created_at);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.set_updated_at() from public, anon, authenticated;

do $$ declare table_name text;
begin
  foreach table_name in array array['profiles','households','accounts','categories','transactions','recurrence_rules','debt_goals','subscriptions']
  loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name);
  end loop;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  household_id uuid;
begin
  insert into public.profiles(id) values (new.id);
  insert into public.households(name, kind, created_by)
  values ('Mi hogar', 'individual', new.id)
  returning id into household_id;
  insert into public.household_members(household_id, user_id, role, status)
  values (household_id, new.id, 'owner', 'active');
  insert into public.subscriptions(household_id) values (household_id);
  update public.profiles set current_household_id = household_id where id = new.id;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();
