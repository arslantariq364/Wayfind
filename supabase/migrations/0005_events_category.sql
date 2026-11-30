-- New "events" category: tech events open to the public (DevFests, Build with AI days,
-- workshops, meetups) from GDG chapters and GDG on Campus university chapters.
alter table public.opportunities drop constraint if exists opportunities_category_check;
alter table public.opportunities add constraint opportunities_category_check check (category in
  ('internships', 'jobs', 'research', 'hackathons', 'scholarships', 'courses', 'competitions', 'events'));
