alter table public.ai_usage
  alter column user_id drop not null;

alter table public.ai_usage
  drop constraint if exists ai_usage_user_id_fkey;

alter table public.ai_usage
  add constraint ai_usage_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

create or replace function public.delete_account_data(p_user_id uuid, p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_household_id uuid;
  v_partner_user_id uuid;
  v_account record;
  v_shared_account_id uuid;
begin
  if p_user_id is null then
    raise exception 'User id is required';
  end if;
  if p_session_id is null or not exists (
    select 1
    from auth.sessions session_record
    where session_record.id = p_session_id
      and session_record.user_id = p_user_id
      and session_record.created_at >= now() - interval '10 minutes'
  ) then
    raise exception 'Recent authentication required';
  end if;

  for v_household_id in
    select affected.household_id
    from (
      select h.id as household_id from public.households h where h.created_by = p_user_id
      union
      select m.household_id from public.household_members m where m.user_id = p_user_id
      union
      select a.household_id from public.accounts a where a.owner_user_id = p_user_id or a.created_by = p_user_id
      union
      select tx.household_id from public.transactions tx where tx.owner_user_id = p_user_id or tx.created_by = p_user_id
      union
      select rr.household_id from public.recurrence_rules rr where rr.owner_user_id = p_user_id
      union
      select dg.household_id from public.debt_goals dg where dg.owner_user_id = p_user_id
      union
      select sr.household_id from public.scenario_runs sr where sr.created_by = p_user_id
      union
      select aiu.household_id from public.ai_usage aiu where aiu.user_id = p_user_id
      union
      select aim.household_id from public.ai_messages aim where aim.created_by = p_user_id
      union
      select i.household_id from public.invitations i where i.created_by = p_user_id
      union
      select ae.household_id from public.audit_events ae where ae.actor_user_id = p_user_id and ae.household_id is not null
    ) affected
    order by affected.household_id
  loop
    perform 1
    from public.households
    where id = v_household_id
    for update;

    select m.user_id
      into v_partner_user_id
    from public.household_members m
    where m.household_id = v_household_id
      and m.user_id <> p_user_id
      and m.status = 'active'
    order by m.user_id
    limit 1
    for update;

    if v_partner_user_id is null then
      delete from public.audit_events
      where household_id = v_household_id;
      delete from public.households
      where id = v_household_id;
    else
      delete from public.invitations
      where household_id = v_household_id
        and created_by = p_user_id;

      delete from public.transactions
      where household_id = v_household_id
        and visibility = 'private'
        and (owner_user_id = p_user_id or created_by = p_user_id);

      update public.transactions
      set owner_user_id = case when owner_user_id = p_user_id then v_partner_user_id else owner_user_id end,
          created_by = case when created_by = p_user_id then v_partner_user_id else created_by end
      where household_id = v_household_id
        and visibility = 'shared'
        and (owner_user_id = p_user_id or created_by = p_user_id);

      delete from public.recurrence_rules
      where household_id = v_household_id
        and visibility = 'private'
        and owner_user_id = p_user_id;

      update public.recurrence_rules
      set owner_user_id = v_partner_user_id
      where household_id = v_household_id
        and visibility = 'shared'
        and owner_user_id = p_user_id;

      delete from public.debt_goals
      where household_id = v_household_id
        and visibility = 'private'
        and owner_user_id = p_user_id;

      update public.debt_goals
      set owner_user_id = v_partner_user_id
      where household_id = v_household_id
        and visibility = 'shared'
        and owner_user_id = p_user_id;

      delete from public.scenario_runs
      where household_id = v_household_id
        and visibility = 'private'
        and created_by = p_user_id;

      update public.scenario_runs
      set created_by = v_partner_user_id
      where household_id = v_household_id
        and visibility = 'shared'
        and created_by = p_user_id;

      delete from public.ai_messages
      where household_id = v_household_id
        and visibility = 'private'
        and created_by = p_user_id;

      update public.ai_messages
      set created_by = v_partner_user_id
      where household_id = v_household_id
        and visibility = 'shared'
        and created_by = p_user_id;

      for v_account in
        select a.id, a.kind
        from public.accounts a
        where a.household_id = v_household_id
          and a.owner_user_id = p_user_id
          and a.visibility = 'private'
          and (
            exists (select 1 from public.transactions tx where tx.account_id = a.id and tx.household_id = v_household_id)
            or exists (select 1 from public.recurrence_rules rr where rr.account_id = a.id and rr.household_id = v_household_id)
          )
      loop
        insert into public.accounts (
          household_id, owner_user_id, created_by, name, kind, opening_balance_cents, visibility
        ) values (
          v_household_id, v_partner_user_id, v_partner_user_id, 'Cuenta compartida', v_account.kind, 0, 'shared'
        )
        returning id into v_shared_account_id;

        update public.transactions
        set account_id = v_shared_account_id
        where household_id = v_household_id
          and account_id = v_account.id;

        update public.recurrence_rules
        set account_id = v_shared_account_id
        where household_id = v_household_id
          and account_id = v_account.id;
      end loop;

      update public.accounts a
      set owner_user_id = v_partner_user_id,
          created_by = case when a.created_by = p_user_id then v_partner_user_id else a.created_by end,
          visibility = 'shared'
      where a.household_id = v_household_id
        and a.owner_user_id = p_user_id
        and a.visibility = 'shared';

      delete from public.accounts
      where household_id = v_household_id
        and owner_user_id = p_user_id;

      update public.accounts
      set created_by = v_partner_user_id
      where household_id = v_household_id
        and created_by = p_user_id;

      update public.households
      set created_by = case when created_by = p_user_id then v_partner_user_id else created_by end,
          kind = 'individual'
      where id = v_household_id;

      update public.household_members
      set role = 'owner'
      where household_id = v_household_id
        and user_id = v_partner_user_id;

      update public.ai_usage
      set user_id = null
      where household_id = v_household_id
        and user_id = p_user_id;

      delete from public.household_members
      where household_id = v_household_id
        and user_id = p_user_id;
    end if;
  end loop;

  delete from public.invitations
  where created_by = p_user_id;

  update public.audit_events
  set actor_user_id = null
  where actor_user_id = p_user_id;

  delete from public.ai_consents
  where user_id = p_user_id;
end;
$$;

revoke all on function public.delete_account_data(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.delete_account_data(uuid, uuid)
  to service_role;
