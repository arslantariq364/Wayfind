-- Avatars: a chosen preset illustration, or an uploaded photo.
--
-- Display precedence (see src/components/user-avatar.tsx):
--   1. profiles.avatar_url    — an uploaded photo (or the OAuth provider photo)
--   2. profiles.avatar_preset — a built-in illustration the user picked
--   3. a deterministic preset derived from the user id (no row write needed)
--
-- Valid preset ids live in src/lib/avatars.ts; the API validates them. The DB
-- only enforces the id shape so adding a preset never needs a migration.

alter table public.profiles
  add column if not exists avatar_preset text
  check (avatar_preset is null or avatar_preset ~ '^[a-z][a-z-]{1,31}$');

-- ---------------------------------------------------------------------------
-- Storage: public "avatars" bucket, each user owns the folder named by their id.
-- Public so <img> tags can load photos without signed URLs; writes are owner-only.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars owner read" on storage.objects;
create policy "avatars owner read" on storage.objects for select
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatars owner insert" on storage.objects;
create policy "avatars owner insert" on storage.objects for insert
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatars owner update" on storage.objects;
create policy "avatars owner update" on storage.objects for update
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "avatars owner delete" on storage.objects;
create policy "avatars owner delete" on storage.objects for delete
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
