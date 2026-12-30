alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.invitations enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.recurrence_rules enable row level security;
alter table public.debt_goals enable row level security;
alter table public.scenario_runs enable row level security;
alter table public.ai_consents enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_messages enable row level security;
alter table public.subscriptions enable row level security;
alter table public.audit_events enable row level security;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_active_member(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select exists (
  select 1 from public.household_members
  where household_id = p_household_id
    and user_id = auth.uid()
    and status = 'active'
) $$;

create or replace function private.can_read_private_or_shared(
  p_household_id uuid,
  p_owner_user_id uuid,
  p_visibility text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$ select private.is_active_member(p_household_id)
  and (p_visibility = 'shared' or p_owner_user_id = auth.uid()) $$;

revoke all on function private.is_active_member(uuid) from public, anon;
revoke all on function private.can_read_private_or_shared(uuid, uuid, text) from public, anon;
grant execute on function private.is_active_member(uuid) to authenticated;
grant execute on function private.can_read_private_or_shared(uuid, uuid, text) to authenticated;

create or replace function private.prevent_scope_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if to_jsonb(new) -> 'household_id' is distinct from to_jsonb(old) -> 'household_id'
    or to_jsonb(new) -> 'owner_user_id' is distinct from to_jsonb(old) -> 'owner_user_id'
    or to_jsonb(new) -> 'created_by' is distinct from to_jsonb(old) -> 'created_by'
    or to_jsonb(new) -> 'account_id' is distinct from to_jsonb(old) -> 'account_id' then
    raise exception 'Record ownership and household scope are immutable';
  end if;
  return new;
end;
$$;
revoke all on function private.prevent_scope_change() from public, anon, authenticated;

create trigger prevent_account_scope_change before update on public.accounts
  for each row execute function private.prevent_scope_change();
create trigger prevent_transaction_scope_change before update on public.transactions
  for each row execute function private.prevent_scope_change();
create trigger prevent_recurrence_scope_change before update on public.recurrence_rules
  for each row execute function private.prevent_scope_change();
create trigger prevent_debt_goal_scope_change before update on public.debt_goals
  for each row execute function private.prevent_scope_change();
create trigger prevent_scenario_scope_change before update on public.scenario_runs
  for each row execute function private.prevent_scope_change();
create trigger prevent_ai_message_scope_change before update on public.ai_messages
  for each row execute function private.prevent_scope_change();

create policy "profiles own only" on public.profiles
  for select to authenticated
  using (id = auth.uid())
;
create policy "users update own profile" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "members read households" on public.households
  for select to authenticated
  using (private.is_active_member(id));
create policy "owners update households" on public.households
  for update to authenticated
  using (private.is_active_member(id) and exists (
    select 1 from public.household_members
    where household_id = id and user_id = auth.uid() and role = 'owner' and status = 'active'
  ))
  with check (private.is_active_member(id));

create policy "members read memberships" on public.household_members
  for select to authenticated
  using (private.is_active_member(household_id));

create policy "owners read invitations" on public.invitations
  for select to authenticated
  using (
    private.is_active_member(household_id)
    and created_by = auth.uid()
    and exists (
      select 1 from public.household_members
      where household_id = invitations.household_id
        and user_id = auth.uid() and role = 'owner' and status = 'active'
    )
  );
create policy "owners delete invitations" on public.invitations
  for delete to authenticated
  using (
    private.is_active_member(household_id)
    and created_by = auth.uid()
    and exists (
      select 1 from public.household_members
      where household_id = invitations.household_id
        and user_id = auth.uid() and role = 'owner' and status = 'active'
    )
  );

create policy "visible accounts read" on public.accounts
  for select to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
;
create policy "owners create accounts" on public.accounts
  for insert to authenticated
  with check (
    private.is_active_member(household_id)
    and owner_user_id = auth.uid()
    and created_by = auth.uid()
  );
create policy "visible accounts update" on public.accounts
  for update to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
  with check (private.can_read_private_or_shared(household_id, owner_user_id, visibility));
create policy "visible accounts delete" on public.accounts
  for delete to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility));

create policy "read categories" on public.categories
  for select to authenticated
  using (household_id is null or private.is_active_member(household_id))
;
create policy "create household categories" on public.categories
  for insert to authenticated
  with check (household_id is not null and private.is_active_member(household_id));
create policy "update household categories" on public.categories
  for update to authenticated
  using (household_id is not null and private.is_active_member(household_id))
  with check (household_id is not null and private.is_active_member(household_id));
create policy "delete household categories" on public.categories
  for delete to authenticated
  using (household_id is not null and private.is_active_member(household_id));

create policy "visible transactions read" on public.transactions
  for select to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
;
create policy "owners create transactions" on public.transactions
  for insert to authenticated
  with check (
    private.is_active_member(household_id)
    and created_by = auth.uid()
    and owner_user_id = auth.uid()
    and exists (
      select 1 from public.accounts
      where id = account_id and household_id = transactions.household_id
    )
    and (
      category_id is null
      or exists (
        select 1 from public.categories
        where id = category_id
          and (household_id = transactions.household_id or household_id is null)
      )
    )
  );
create policy "visible transactions update" on public.transactions
  for update to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
  with check (
    private.can_read_private_or_shared(household_id, owner_user_id, visibility)
    and (
      category_id is null
      or exists (
        select 1 from public.categories
        where id = category_id
          and (household_id = transactions.household_id or household_id is null)
      )
    )
  );
create policy "visible transactions delete" on public.transactions
  for delete to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility));

create policy "visible recurrence rules read" on public.recurrence_rules
  for select to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
;
create policy "owners create recurrence rules" on public.recurrence_rules
  for insert to authenticated
  with check (
    private.is_active_member(household_id)
    and owner_user_id = auth.uid()
    and account_id is not null
    and exists (
      select 1 from public.accounts
      where id = account_id and household_id = recurrence_rules.household_id
    )
    and (
      category_id is null
      or exists (
        select 1 from public.categories
        where id = category_id
          and (household_id = recurrence_rules.household_id or household_id is null)
      )
    )
  );
create policy "visible recurrence rules update" on public.recurrence_rules
  for update to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
  with check (
    private.can_read_private_or_shared(household_id, owner_user_id, visibility)
    and account_id is not null
  );
create policy "visible recurrence rules delete" on public.recurrence_rules
  for delete to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility));

create policy "visible debt and goals read" on public.debt_goals
  for select to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
;
create policy "owners create debt and goals" on public.debt_goals
  for insert to authenticated
  with check (private.is_active_member(household_id) and owner_user_id = auth.uid());
create policy "visible debt and goals update" on public.debt_goals
  for update to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility))
  with check (private.can_read_private_or_shared(household_id, owner_user_id, visibility));
create policy "visible debt and goals delete" on public.debt_goals
  for delete to authenticated
  using (private.can_read_private_or_shared(household_id, owner_user_id, visibility));

create policy "visible scenarios read" on public.scenario_runs
  for select to authenticated
  using (private.can_read_private_or_shared(household_id, created_by, visibility))
;
create policy "owners create scenarios" on public.scenario_runs
  for insert to authenticated
  with check (private.is_active_member(household_id) and created_by = auth.uid());
create policy "visible scenarios update" on public.scenario_runs
  for update to authenticated
  using (private.can_read_private_or_shared(household_id, created_by, visibility))
  with check (private.can_read_private_or_shared(household_id, created_by, visibility));
create policy "visible scenarios delete" on public.scenario_runs
  for delete to authenticated
  using (private.can_read_private_or_shared(household_id, created_by, visibility));

create policy "own ai consents" on public.ai_consents
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own household ai usage" on public.ai_usage
  for select to authenticated
  using (private.is_active_member(household_id) and user_id = auth.uid());

create policy "visible ai messages read" on public.ai_messages
  for select to authenticated
  using (private.can_read_private_or_shared(household_id, created_by, visibility))
;
create policy "owners create ai messages" on public.ai_messages
  for insert to authenticated
  with check (private.is_active_member(household_id) and created_by = auth.uid());
create policy "visible ai messages update" on public.ai_messages
  for update to authenticated
  using (private.can_read_private_or_shared(household_id, created_by, visibility))
  with check (private.can_read_private_or_shared(household_id, created_by, visibility));
create policy "visible ai messages delete" on public.ai_messages
  for delete to authenticated
  using (private.can_read_private_or_shared(household_id, created_by, visibility));

create policy "members read subscriptions" on public.subscriptions
  for select to authenticated
  using (private.is_active_member(household_id));

create policy "own audit events" on public.audit_events
  for select to authenticated
  using (
    actor_user_id = auth.uid()
    or private.is_active_member(household_id)
  );

revoke all on all tables in schema public from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, locale, currency, timezone, onboarding_completed) on public.profiles to authenticated;
grant select on public.households to authenticated;
grant update (name) on public.households to authenticated;
grant select on public.household_members to authenticated;
grant select, insert, delete on public.invitations to authenticated;
grant select, insert, update, delete on public.accounts to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.recurrence_rules to authenticated;
grant select, insert, update, delete on public.debt_goals to authenticated;
grant select, insert, update, delete on public.scenario_runs to authenticated;
grant select, insert, update, delete on public.ai_consents to authenticated;
grant select on public.ai_usage to authenticated;
grant select, insert, update, delete on public.ai_messages to authenticated;
grant select on public.subscriptions to authenticated;
grant select on public.audit_events to authenticated;
