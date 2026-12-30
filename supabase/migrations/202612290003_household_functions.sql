create or replace function public.enforce_active_member_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.households where id = new.household_id for update;
  if new.status = 'active' and (
    select count(*) from public.household_members
    where household_id = new.household_id
      and status = 'active'
      and user_id <> new.user_id
  ) >= 2 then
    raise exception 'A household can have at most two active members';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_active_member_limit() from public, anon, authenticated;

drop trigger if exists enforce_active_member_limit on public.household_members;
create trigger enforce_active_member_limit
before insert or update on public.household_members
for each row execute function public.enforce_active_member_limit();

create or replace function public.create_invitation(
  p_household_id uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_share_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invitation_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_share_consent is not true then raise exception 'Explicit sharing consent is required'; end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid invitation token hash'; end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '7 days' then
    raise exception 'Invitation expiration must be within seven days';
  end if;

  perform 1 from public.households where id = p_household_id for update;
  if not found then raise exception 'Household not found'; end if;

  if not exists (
    select 1 from public.household_members
    where household_id = p_household_id
      and user_id = auth.uid()
      and role = 'owner'
      and status = 'active'
  ) then raise exception 'Only an active owner can invite a partner'; end if;

  if not exists (
    select 1 from public.households where id = p_household_id and kind = 'individual'
  ) then raise exception 'This household cannot accept another member'; end if;

  if (select count(*) from public.household_members
      where household_id = p_household_id and status = 'active') >= 2 then
    raise exception 'Household already has two members';
  end if;

  if exists (
    select 1 from public.invitations
    where household_id = p_household_id
      and accepted_at is null
      and revoked_at is null
      and expires_at > now()
  ) then raise exception 'An active invitation already exists'; end if;

  insert into public.invitations(
    household_id, token_hash, expires_at, created_by, inviter_consent_at
  ) values (
    p_household_id, p_token_hash, p_expires_at, auth.uid(), now()
  )
  returning id into invitation_id;
  insert into public.audit_events(actor_user_id, household_id, action, entity_type, entity_id)
  values (auth.uid(), p_household_id, 'create_invitation', 'invitation', invitation_id);
  return invitation_id;
end;
$$;

revoke all on function public.create_invitation(uuid, text, timestamptz, boolean) from public, anon;
grant execute on function public.create_invitation(uuid, text, timestamptz, boolean) to authenticated;

create or replace function public.accept_invitation(p_token_hash text, p_share_consent boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invitation record;
  active_count integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_share_consent is not true then raise exception 'Explicit sharing consent is required'; end if;

  select * into invitation
  from public.invitations
  where token_hash = p_token_hash
  for update;

  if invitation.id is null then raise exception 'Invitation not found'; end if;
  if invitation.revoked_at is not null then raise exception 'Invitation revoked'; end if;
  if invitation.accepted_at is not null then raise exception 'Invitation already accepted'; end if;
  if invitation.expires_at <= now() then raise exception 'Invitation expired'; end if;
  if invitation.inviter_consent_at is null then raise exception 'Inviter consent is missing'; end if;

  perform 1 from public.households where id = invitation.household_id for update;

  if exists (
    select 1 from public.household_members
    where household_id = invitation.household_id
      and user_id = auth.uid()
      and status = 'active'
  ) then raise exception 'Already an active household member'; end if;

  select count(*) into active_count
  from public.household_members
  where household_id = invitation.household_id and status = 'active';
  if active_count >= 2 then raise exception 'Household already has two members'; end if;

  insert into public.household_members(household_id, user_id, role, status)
  values (invitation.household_id, auth.uid(), 'member', 'active')
  on conflict (household_id, user_id) do update set status = 'active';

  update public.households
  set kind = 'couple'
  where id = invitation.household_id;
  update public.profiles
  set current_household_id = invitation.household_id
  where id = auth.uid();

  update public.invitations
  set accepted_at = now(), invitee_consent_at = now()
  where id = invitation.id;

  insert into public.audit_events(actor_user_id, household_id, action, entity_type, entity_id)
  values (auth.uid(), invitation.household_id, 'accept_invitation', 'invitation', invitation.id);

  return invitation.household_id;
end;
$$;

revoke all on function public.accept_invitation(text, boolean) from public, anon;
grant execute on function public.accept_invitation(text, boolean) to authenticated;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  update public.invitations
  set revoked_at = now()
  where id = p_invitation_id
    and created_by = auth.uid()
    and accepted_at is null
    and revoked_at is null
    and exists (
      select 1 from public.household_members
      where household_id = invitations.household_id
        and user_id = auth.uid()
        and role = 'owner'
        and status = 'active'
    );
  if not found then raise exception 'Invitation not found or cannot be revoked'; end if;
  insert into public.audit_events(actor_user_id, household_id, action, entity_type, entity_id)
  select auth.uid(), household_id, 'revoke_invitation', 'invitation', id
  from public.invitations
  where id = p_invitation_id;
end;
$$;

revoke all on function public.revoke_invitation(uuid) from public, anon;
grant execute on function public.revoke_invitation(uuid) to authenticated;
