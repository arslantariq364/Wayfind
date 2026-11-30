-- OpportunityHub schema
-- Run this in the Supabase SQL editor (or `supabase db push`).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  user_type text not null default 'student' check (user_type in ('student', 'professional')),
  headline text,
  current_level text,          -- e.g. "2nd year BSCS", "Junior developer"
  education text,
  goals text,
  location text,
  country text,
  open_to_remote boolean not null default true,
  skills text[] not null default '{}',
  interests text[] not null default '{}',
  preferred_categories text[] not null default '{}',
  experience jsonb not null default '[]'::jsonb,
  resume_path text,
  resume_summary text,
  ai_profile jsonb,
  onboarded boolean not null default false,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  email_notifications boolean not null default true,  -- used by future email alerts
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Opportunities (aggregated from external sources + curated)
-- ---------------------------------------------------------------------------
create table if not exists public.opportunities (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  external_id text not null,
  category text not null check (category in
    ('internships', 'jobs', 'research', 'hackathons', 'scholarships', 'courses', 'competitions')),
  title text not null,
  organization text,
  description text,
  url text not null,
  logo_url text,
  location text,
  is_remote boolean not null default false,
  is_free boolean not null default true,
  reward text,                  -- prize / stipend / salary / funding
  tags text[] not null default '{}',
  starts_at timestamptz,
  deadline timestamptz,
  posted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_id)
);

create index if not exists opportunities_category_idx on public.opportunities (category);
create index if not exists opportunities_deadline_idx on public.opportunities (deadline);
create index if not exists opportunities_tags_idx on public.opportunities using gin (tags);

-- ---------------------------------------------------------------------------
-- Per-user match scores
-- ---------------------------------------------------------------------------
create table if not exists public.user_matches (
  user_id uuid not null references public.profiles (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  score int not null,
  reasons text[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);
create index if not exists user_matches_score_idx on public.user_matches (user_id, score desc);

-- ---------------------------------------------------------------------------
-- Saved / applied
-- ---------------------------------------------------------------------------
create table if not exists public.saved_opportunities (
  user_id uuid not null references public.profiles (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  status text not null default 'saved' check (status in ('saved', 'applied')),
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

-- ---------------------------------------------------------------------------
-- Notifications (in-app now, email later via emailed_at)
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  opportunity_id uuid references public.opportunities (id) on delete cascade,
  type text not null default 'match',
  title text not null,
  body text,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, opportunity_id, type)
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Cached AI insights ("why this fits you")
-- ---------------------------------------------------------------------------
create table if not exists public.ai_insights (
  user_id uuid not null references public.profiles (id) on delete cascade,
  opportunity_id uuid not null references public.opportunities (id) on delete cascade,
  content jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, opportunity_id)
);

-- ---------------------------------------------------------------------------
-- Sync log
-- ---------------------------------------------------------------------------
create table if not exists public.sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  results jsonb
);

-- ---------------------------------------------------------------------------
-- updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists opportunities_updated_at on public.opportunities;
create trigger opportunities_updated_at before update on public.opportunities
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Auto-create a profile for every new auth user (email, Google, GitHub)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.opportunities enable row level security;
alter table public.user_matches enable row level security;
alter table public.saved_opportunities enable row level security;
alter table public.notifications enable row level security;
alter table public.ai_insights enable row level security;
alter table public.sync_runs enable row level security;

drop policy if exists "profiles self read" on public.profiles;
create policy "profiles self read" on public.profiles for select using (auth.uid() = id);
drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id and plan = (select p.plan from public.profiles p where p.id = auth.uid()));

-- Opportunities are public to read; only the service role writes them.
drop policy if exists "opportunities public read" on public.opportunities;
create policy "opportunities public read" on public.opportunities for select using (true);

drop policy if exists "matches self read" on public.user_matches;
create policy "matches self read" on public.user_matches for select using (auth.uid() = user_id);

drop policy if exists "saved self all" on public.saved_opportunities;
create policy "saved self all" on public.saved_opportunities for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "notifications self read" on public.notifications;
create policy "notifications self read" on public.notifications for select using (auth.uid() = user_id);
drop policy if exists "notifications self update" on public.notifications;
create policy "notifications self update" on public.notifications for update
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "insights self read" on public.ai_insights;
create policy "insights self read" on public.ai_insights for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Storage: private "resumes" bucket, each user owns the folder named by their id
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('resumes', 'resumes', false, 10485760)
on conflict (id) do nothing;

drop policy if exists "resumes owner read" on storage.objects;
create policy "resumes owner read" on storage.objects for select
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "resumes owner insert" on storage.objects;
create policy "resumes owner insert" on storage.objects for insert
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "resumes owner update" on storage.objects;
create policy "resumes owner update" on storage.objects for update
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "resumes owner delete" on storage.objects;
create policy "resumes owner delete" on storage.objects for delete
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
