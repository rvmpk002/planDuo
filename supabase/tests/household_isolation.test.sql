begin;
create extension if not exists pgtap;

select plan(40);

insert into auth.users (id, email, email_confirmed_at)
values
  ('11111111-1111-4111-8111-111111111111', 'rls-a@example.test', now()),
  ('22222222-2222-4222-8222-222222222222', 'rls-b@example.test', now()),
  ('33333333-3333-4333-8333-333333333333', 'rls-c@example.test', now()),
  ('44444444-4444-4444-8444-444444444444', 'rls-d@example.test', now());

insert into public.user_ai_credentials (user_id, provider, encrypted_api_key)
values
  ('11111111-1111-4111-8111-111111111111', 'gemini', 'ciphertext-test-a'),
  ('22222222-2222-4222-8222-222222222222', 'gemini', 'ciphertext-test-b');
insert into public.ai_consents (user_id, provider, consent_version, granted_at)
values
  ('11111111-1111-4111-8111-111111111111', 'gemini', 'ai-chat-v2', now()),
  ('22222222-2222-4222-8222-222222222222', 'gemini', 'ai-chat-v2', now());
insert into public.ai_chat_messages (user_id, role, content)
values
  ('11111111-1111-4111-8111-111111111111', 'user', 'Pregunta privada de A'),
  ('22222222-2222-4222-8222-222222222222', 'user', 'Pregunta privada de B');

select ok(
  has_table_privilege('service_role', 'public.ai_usage', 'SELECT')
    and has_column_privilege('service_role', 'public.ai_usage', 'status', 'UPDATE')
    and has_column_privilege('service_role', 'public.ai_usage', 'tokens_in', 'UPDATE')
    and has_column_privilege('service_role', 'public.ai_usage', 'tokens_out', 'UPDATE'),
  'El rol de servicio puede consultar el uso y actualizar sus campos de resultado'
);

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

select throws_ok(
  $$select encrypted_api_key from public.user_ai_credentials
    where user_id = '11111111-1111-4111-8111-111111111111'$$,
  '42501',
  'permission denied for table user_ai_credentials',
  'Los usuarios autenticados no pueden leer claves Gemini cifradas'
);
select is(
  (select count(*)::integer from public.ai_chat_messages),
  1,
  'B solo puede leer su propio historial de IA'
);
select is(
  (select count(*)::integer from public.ai_chat_messages
   where user_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'B no puede leer el historial de A'
);
select throws_ok(
  $$insert into public.ai_chat_messages (user_id, role, content)
    values ('22222222-2222-4222-8222-222222222222', 'user', 'Inserción no permitida')$$,
  '42501',
  'permission denied for table ai_chat_messages',
  'Los usuarios no pueden insertar directamente mensajes de IA'
);
delete from public.ai_chat_messages
where user_id = '11111111-1111-4111-8111-111111111111';
select is(
  (select count(*)::integer from public.ai_chat_messages
   where user_id = '11111111-1111-4111-8111-111111111111'),
  1,
  'B no puede borrar el historial de A'
);
delete from public.ai_chat_messages
where user_id = '22222222-2222-4222-8222-222222222222';
select is(
  (select count(*)::integer from public.ai_chat_messages),
  0,
  'B puede borrar su propio historial de IA'
);
set local role service_role;
select ok(
  public.reserve_ai_request(
    '11111111-1111-4111-8111-111111111111',
    current_setting('test.household_a')::uuid,
    'gemini', 'test-model', 'ai-chat-v2', 100, 1
  ) is not null,
  'A puede consumir su cuota mensual personal'
);
select ok(
  public.reserve_ai_request(
    '11111111-1111-4111-8111-111111111111',
    current_setting('test.household_a')::uuid,
    'gemini', 'test-model', 'ai-chat-v2', 100, 1
  ) is null,
  'La cuota mensual personal de A se aplica al alcanzar el límite'
);
select ok(
  public.reserve_ai_request(
    '22222222-2222-4222-8222-222222222222',
    current_setting('test.household_a')::uuid,
    'gemini', 'test-model', 'ai-chat-v2', 100, 1
  ) is not null,
  'B conserva su cuota personal aunque A ya alcanzó el límite'
);
reset role;
set local role authenticated;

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
select throws_ok(
  $$select public.create_invitation(
    current_setting('test.household_d')::uuid,
    repeat('b', 64),
    now() + interval '1 day',
    true
  )$$,
  'P0001',
  'An active invitation already exists',
  'Un hogar no puede crear una segunda invitación activa'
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
select set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
select throws_ok(
  $$select public.create_invitation(
    current_setting('test.household_d')::uuid,
    repeat('c', 64),
    now() + interval '1 day',
    true
  )$$,
  'P0001',
  'This household cannot accept another member',
  'No se crean invitaciones cuando el hogar ya tiene dos integrantes'
);
select throws_ok(
  $$insert into public.household_members(household_id, user_id, role, status)
    values (
      current_setting('test.household_d')::uuid,
      '11111111-1111-4111-8111-111111111111',
      'member',
      'active'
    )$$,
  'P0001',
  'A household can have at most two active members',
  'El trigger impide que una tercera persona se active en el hogar'
);

insert into public.accounts (
  id, household_id, owner_user_id, created_by, name, kind, opening_balance_cents, visibility
) values (
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  current_setting('test.household_d')::uuid,
  '44444444-4444-4444-8444-444444444444',
  '44444444-4444-4444-8444-444444444444',
  'Cuenta compartida de prueba',
  'cash',
  100000,
  'shared'
);
insert into public.transactions (
  id, household_id, account_id, created_by, owner_user_id, visibility,
  kind, amount_cents, occurred_on, due_on, category_id, note, status
) values
  (
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    current_setting('test.household_d')::uuid,
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    '44444444-4444-4444-8444-444444444444',
    '44444444-4444-4444-8444-444444444444',
    'private', 'expense', 1000, current_date, null, null, 'Privado a eliminar', 'posted'
  ),
  (
    'ffffffff-ffff-4fff-8fff-ffffffffffff',
    current_setting('test.household_d')::uuid,
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    '44444444-4444-4444-8444-444444444444',
    '44444444-4444-4444-8444-444444444444',
    'shared', 'expense', 2000, current_date, null, null, 'Compartido a conservar', 'posted'
  );
insert into public.accounts (
  id, household_id, owner_user_id, created_by, name, kind, opening_balance_cents, visibility
) values (
  'abababab-abab-4bab-8bab-abababababab',
  current_setting('test.household_d')::uuid,
  '44444444-4444-4444-8444-444444444444',
  '44444444-4444-4444-8444-444444444444',
  'Cuenta privada de prueba',
  'cash',
  99999,
  'private'
);
insert into public.transactions (
  id, household_id, account_id, created_by, owner_user_id, visibility,
  kind, amount_cents, occurred_on, due_on, category_id, note, status
) values (
  'abababab-abab-4bab-8bab-000000000001',
  current_setting('test.household_d')::uuid,
  'abababab-abab-4bab-8bab-abababababab',
  '44444444-4444-4444-8444-444444444444',
  '44444444-4444-4444-8444-444444444444',
  'shared', 'expense', 3000, current_date, null, null, 'Compartido sin exponer saldo privado', 'posted'
);
insert into public.ai_usage (household_id, user_id, provider, model, month_key, request_count, status)
values (
  current_setting('test.household_d')::uuid,
  '44444444-4444-4444-8444-444444444444',
  'gemini',
  'test-model',
  to_char(now() at time zone 'UTC', 'YYYY-MM'),
  1,
  'success'
);
insert into auth.sessions (id, user_id, created_at)
values
  (
    '88888888-8888-4888-8888-888888888888',
    '44444444-4444-4444-8444-444444444444',
    now() - interval '1 hour'
  ),
  (
    '99999999-9999-4999-8999-999999999999',
    '44444444-4444-4444-8444-444444444444',
    now()
  );
set local role service_role;
select throws_ok(
  $$select public.delete_account_data(
    '44444444-4444-4444-8444-444444444444',
    '88888888-8888-4888-8888-888888888888'
  )$$,
  'P0001',
  'Recent authentication required',
  'El borrado rechaza una sesión que no es reciente'
);
select public.delete_account_data(
  '44444444-4444-4444-8444-444444444444',
  '99999999-9999-4999-8999-999999999999'
);
reset role;
select is(
  (select count(*)::integer from public.transactions
   where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'),
  0,
  'El borrado elimina los movimientos privados de quien sale'
);
select is(
  (select owner_user_id::text || ':' || created_by::text from public.transactions
   where id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
  '33333333-3333-4333-8333-333333333333:33333333-3333-4333-8333-333333333333',
  'El borrado transfiere al integrante restante los movimientos compartidos'
);
select is(
  (select account.visibility || ':' || account.opening_balance_cents::text || ':' || account.owner_user_id::text
   from public.transactions tx
   join public.accounts account on account.id = tx.account_id
   where tx.id = 'abababab-abab-4bab-8bab-000000000001'),
  'shared:0:33333333-3333-4333-8333-333333333333',
  'La transferencia no revela el saldo inicial de una cuenta que era privada'
);
select is(
  (select role from public.household_members
   where household_id = current_setting('test.household_d')::uuid
     and user_id = '33333333-3333-4333-8333-333333333333'),
  'owner',
  'El integrante restante se convierte en propietario del hogar'
);
select is(
  (select kind from public.households where id = current_setting('test.household_d')::uuid),
  'individual',
  'El hogar restante puede volver a invitar a otra pareja'
);
select is(
  (select count(*)::integer from public.ai_usage
   where household_id = current_setting('test.household_d')::uuid and user_id is null),
  1,
  'Se conserva el agregado de cuota sin la identidad de la cuenta eliminada'
);
delete from auth.users where id = '44444444-4444-4444-8444-444444444444';
select is(
  (select count(*)::integer from auth.users where id = '44444444-4444-4444-8444-444444444444'),
  0,
  'El usuario puede eliminarse después de limpiar referencias'
);

select * from finish();
rollback;
