-- Activate the FIRST administrator. Run once, as the postgres role (Supabase SQL editor).
-- 1. Create the user first: Supabase dashboard → Authentication → Users → Add user (or sign up in the app).
-- 2. Replace the email below, then run this script.
-- Why this is needed: new accounts are inactive viewers, and no signed-in user can promote themselves.
-- Running in the SQL editor is "service context" (no end-user JWT), which the profile guard allows.
update public.profiles
   set role = 'admin', is_active = true
 where email = 'you@example.com'
returning id, email, role, is_active;   -- must return exactly 1 row; 0 rows means the user does not exist yet
