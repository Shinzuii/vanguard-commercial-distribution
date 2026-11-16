-- Supabase's default ACLs grant anon full privileges on every new object in public. The app never serves
-- unauthenticated users, so remove all anon access and stop future objects from inheriting it.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from anon;

alter default privileges for role postgres in schema public revoke all on tables    from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke all on functions from anon;
