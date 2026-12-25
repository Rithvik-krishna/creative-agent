-- Run this in your Supabase SQL Editor to create the tables and RLS policies.

create table if not exists public.conversations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  turns jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists conversations_user_updated_idx
  on public.conversations (user_id, updated_at desc);

alter table public.conversations enable row level security;

create policy "Users can view own conversations"
  on public.conversations for select
  using (auth.uid() = user_id);

create policy "Users can insert own conversations"
  on public.conversations for insert
  with check (auth.uid() = user_id);

create policy "Users can update own conversations"
  on public.conversations for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own conversations"
  on public.conversations for delete
  using (auth.uid() = user_id);

-- Server-only ownership table: RLS enabled with NO client policies.
-- Only the Next.js server reads and writes this table using SUPABASE_SERVICE_ROLE_KEY.
create table if not exists public.response_owners (
  response_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id text not null
);

create index if not exists response_owners_user_conv_idx
  on public.response_owners (user_id, conversation_id);

alter table public.response_owners enable row level security;
