create table public.ai_chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(btrim(content)) between 1 and 3000),
  created_at timestamptz not null default now()
);

alter table public.ai_chat_messages enable row level security;
revoke all on table public.ai_chat_messages from public, anon, authenticated;
grant select, delete on table public.ai_chat_messages to authenticated;
grant all on table public.ai_chat_messages to service_role;

create policy "users read own AI chat history" on public.ai_chat_messages
  for select to authenticated
  using (user_id = auth.uid());
create policy "users delete own AI chat history" on public.ai_chat_messages
  for delete to authenticated
  using (user_id = auth.uid());

create index ai_chat_messages_user_created_at_idx
  on public.ai_chat_messages (user_id, created_at, id);
