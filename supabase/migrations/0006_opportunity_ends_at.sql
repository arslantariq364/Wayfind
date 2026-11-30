-- When an event or contest finishes (sources provide it: Codeforces, CLIST, MLH, GDG, Devpost).
-- Lets cards show duration ("1h 30m", "48 hours") and live status ("Live now · ends in 3h").
alter table public.opportunities add column if not exists ends_at timestamptz;
