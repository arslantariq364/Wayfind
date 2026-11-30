-- Wayfind Assistant chat memory (simple single-table persistence).
-- General chat rows have opportunity_id = null; listing-specific chats reference opportunities.id.

create table if not exists public.chat_messages (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  opportunity_id uuid references public.opportunities (id) on delete cascade,
  role           text not null check (role in ('user', 'assistant')),
  content        text not null,
  is_hidden      boolean not null default false,
  created_at     timestamptz not null default now()
);

create index if not exists chat_messages_user_opp_idx
  on public.chat_messages (user_id, opportunity_id, created_at asc)
  where opportunity_id is not null;

create index if not exists chat_messages_user_general_idx
  on public.chat_messages (user_id, created_at asc)
  where opportunity_id is null;

-- ---------------------------------------------------------------------------
-- Row Level Security & API role grants
-- ---------------------------------------------------------------------------
alter table public.chat_messages enable row level security;

drop policy if exists "chat_messages self select" on public.chat_messages;
create policy "chat_messages self select" on public.chat_messages for select
  using (auth.uid() = user_id);

drop policy if exists "chat_messages self insert" on public.chat_messages;
create policy "chat_messages self insert" on public.chat_messages for insert
  with check (auth.uid() = user_id);

drop policy if exists "chat_messages self delete" on public.chat_messages;
create policy "chat_messages self delete" on public.chat_messages for delete
  using (auth.uid() = user_id);

grant all on table public.chat_messages to service_role;
grant select, insert, delete on table public.chat_messages to authenticated;
