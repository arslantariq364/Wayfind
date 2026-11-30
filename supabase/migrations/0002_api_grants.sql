-- New Supabase projects don't grant the API roles access to public tables by default.
-- RLS policies (0001) still decide which rows anon/authenticated can see.
grant usage on schema public to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant select on public.opportunities to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.user_matches to authenticated;
grant select, insert, update, delete on public.saved_opportunities to authenticated;
grant select, update on public.notifications to authenticated;
grant select on public.ai_insights to authenticated;
