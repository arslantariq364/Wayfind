-- Email alerts: a daily digest of new strong matches, and deadline reminders for saved listings.
-- notifications.emailed_at and profiles.email_notifications already exist (0001).

-- When the last digest went to this user, so we send at most one a day.
alter table public.profiles add column if not exists last_digest_at timestamptz;

-- When we last reminded the user about this saved listing's deadline (once per listing).
alter table public.saved_opportunities add column if not exists reminded_at timestamptz;

-- Fast lookup of notifications that still need emailing.
create index if not exists notifications_unemailed_idx
  on public.notifications (user_id, created_at desc)
  where emailed_at is null;
