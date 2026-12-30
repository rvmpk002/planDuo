begin;
create extension if not exists pgtap;

select plan(19);

insert into auth.users (id, email, email_confirmed_at)
values
  ('11111111-1111-4111-8111-111111111111', 'rls-a@example.test', now()),
  ('22222222-2222-4222-8222-222222222222', 'rls-b@example.test', now()),
  ('33333333-3333-4333-8333-333333333333', 'rls-c@example.test', now()),
  ('44444444-4444-4444-8444-444444444444', 'rls-d@example.test', now());

select set_config(
  'test.household_a',
  (select household_id::text from public.household_members where user_id = '11111111-1111-4111-8111-111111111111'),
  true
);
select set_config(
  'test.household_c',
  (select household_id::text from public.household_members where user_id = '33333333-3333-4333-8333-333333333333'),
  true
);
select set_config(
  'test.household_d',
  (select household_id::text from public.household_members where user_id = '44444444-4444-4444-8444-444444444444'),
  true
);

insert into public.household_members (household_id, user_id, role, status)
values (
  current_setting('test.household_a')::uuid,
  '22222222-2222-4222-8222-222222222222',
  'member',
  'active'
);
update public.households set kind = 'couple'
where id = current_setting('test.household_a')::uuid;

insert into public.accounts (
  id, household_id, owner_user_id, created_by, name, kind, opening_balance_cents, visibility
) values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  current_setting('test.household_a')::uuid,
  '11111111-1111-4111-8111-111111111111',
  '11111111-1111-4111-8111-111111111111',
  'Cuenta privada de prueba',
  'cash',
  100000,
  'private'
);

insert into public.transactions (
  id, household_id, account_id, created_by, owner_user_id, visibility,
  kind, amount_cents, occurred_on, due_on, category_id, note, status
) values
  (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    current_setting('test.household_a')::uuid,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '11111111-1111-4111-8111-111111111111',
    '11111111-1111-4111-8111-111111111111',
    'private', 'expense', 1000, current_date, null, null, 'A privado', 'posted'
  ),
  (
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    current_setting('test.household_a')::uuid,
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '11111111-1111-4111-8111-111111111111',
    '11111111-1111-4111-8111-111111111111',
    'shared', 'expense', 2000, current_date, null, null, 'Compartido', 'posted'
  );

insert into public.categories (id, household_id, name, kind, priority)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', null, 'Categoría global de prueba', 'expense', 'optional');

insert into public.debt_goals (
  id, household_id, owner_user_id, entity_type, name, target_cents, saved_cents, target_date, priority, visibility
) values
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    current_setting('test.household_a')::uuid,
    '11111111-1111-4111-8111-111111111111',
    'goal', 'Meta privada', 500000, 100000, current_date + 180, 'important', 'private'
  ),
  (
    'ffffffff-ffff-4fff-8fff-ffffffffffff',
    current_setting('test.household_a')::uuid,
    '11111111-1111-4111-8111-111111111111',
    'goal', 'Meta compartida', 800000, 200000, current_date + 365, 'important', 'shared'
  );
insert into public.debt_goals (
  id, household_id, owner_user_id, entity_type, name, principal_cents, annual_rate_bps,
  min_payment_cents, due_day, visibility
) values
  (
    '99999999-9999-4999-8999-999999999999',
    current_setting('test.household_a')::uuid,
    '11111111-1111-4111-8111-111111111111',
    'debt', 'Deuda privada', 5000000, 1850, 200000, 15, 'private'
  ),
  (
    '88888888-8888-4888-8888-888888888888',
    current_setting('test.household_a')::uuid,
    '11111111-1111-4111-8111-111111111111',
    'debt', 'Deuda compartida', 3000000, null, null, null, 'shared'
  );

set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

select is(
  (select count(*)::integer from public.transactions
   where household_id = current_setting('test.household_a')::uuid),
  1,
  'B solo puede leer el movimiento compartido de A'
);

select lives_ok(
  $$update public.transactions set note = 'Editado por B'
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'$$,
  'B puede editar un movimiento compartido aunque la cuenta origen sea privada'
);

select throws_ok(
  $$update public.transactions
    set owner_user_id = '22222222-2222-4222-8222-222222222222'
    where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'$$,
  'P0001',
  'Record ownership and household scope are immutable',
  'B no puede apropiarse de un movimiento compartido'
);

select lives_ok(
  $$delete from public.categories where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'$$,
  'B no puede eliminar una categoría global'
);
select is(
  (select count(*)::integer from public.categories
   where id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
  1,
  'La categoría global permanece visible después del intento de borrado'
);
select is(
  (select count(*)::integer from public.debt_goals
   where household_id = current_setting('test.household_a')::uuid),
  2,
  'B solo puede leer la meta y deuda compartidas de A'
);
select lives_ok(
  $$update public.debt_goals set saved_cents = 250000
    where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'$$,
  'B puede actualizar el progreso de una meta compartida'
);
select throws_ok(
  $$update public.debt_goals
    set owner_user_id = '22222222-2222-4222-8222-222222222222'
    where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'$$,
  'P0001',
  'Record ownership and household scope are immutable',
  'B no puede apropiarse de una meta compartida'
);

select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
select is(
  (select count(*)::integer from public.transactions
   where household_id = current_setting('test.household_a')::uuid),
  0,
  'C no puede leer transacciones de otro hogar'
);
select is(
  (select count(*)::integer from public.debt_goals
   where household_id = current_setting('test.household_a')::uuid),
  0,
  'C no puede leer metas ni deudas de otro hogar'
);

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select is(
  (select count(*)::integer from public.transactions
   where household_id = current_setting('test.household_a')::uuid),
  2,
  'A puede leer sus movimientos privados y compartidos'
);
select is(
  (select count(*)::integer from public.debt_goals
   where household_id = current_setting('test.household_a')::uuid),
  4,
  'A puede leer sus metas y deudas privadas y compartidas'
);

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
select throws_ok(
  $$select public.create_invitation(
    current_setting('test.household_a')::uuid,
    repeat('e', 64),
    now() + interval '1 day',
    true
  )$$,
  'P0001',
  'Only an active owner can invite a partner',
  'Un integrante no propietario no puede crear invitaciones'
);

select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
select set_config(
  'test.invitation_id',
  public.create_invitation(
    current_setting('test.household_d')::uuid,
    repeat('a', 64),
    now() + interval '1 day',
    true
  )::text,
  true
);
select is(
  (select count(*)::integer from public.invitations
   where id = current_setting('test.invitation_id')::uuid and inviter_consent_at is not null),
  1,
  'La invitación persiste el hash y el consentimiento de quien invita'
);

select set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
select throws_ok(
  $$select public.accept_invitation(repeat('a', 64), false)$$,
  'P0001',
  'Explicit sharing consent is required',
  'No se acepta una invitación sin consentimiento explícito'
);
select is(
  public.accept_invitation(repeat('a', 64), true)::text,
  current_setting('test.household_d'),
  'La persona invitada acepta al hogar solo después de consentir'
);
select is(
  (select count(*)::integer from public.household_members
   where household_id = current_setting('test.household_d')::uuid and status = 'active'),
  2,
  'La aceptación transaccional activa al segundo integrante'
);
select is(
  (select current_household_id::text from public.profiles
   where id = '33333333-3333-4333-8333-333333333333'),
  current_setting('test.household_d'),
  'El hogar actual cambia al hogar aceptado'
);
select throws_ok(
  $$select public.accept_invitation(repeat('a', 64), true)$$,
  'P0001',
  'Invitation already accepted',
  'El enlace de un solo uso no se puede reutilizar'
);

select * from finish();
rollback;
