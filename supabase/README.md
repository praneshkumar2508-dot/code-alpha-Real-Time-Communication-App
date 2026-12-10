# VYRA Supabase Setup

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and run all migrations in order:
   - [001_vyra_schema.sql](./migrations/001_vyra_schema.sql)
   - [002_grants.sql](./migrations/002_grants.sql)
   - [003_auth_security.sql](./migrations/003_auth_security.sql)
   - [004_language_and_walkthrough.sql](./migrations/004_language_and_walkthrough.sql)
3. In **Authentication -> Providers -> Email**, keep Email/Password enabled.
   - For local development convenience, you may optionally disable "Confirm email" under **Authentication -> Providers -> Email** if you want instant login after signup; VYRA handles both email-confirmed and confirmation-required flows cleanly.
4. In **Project Settings -> API**, copy:
   - `Project URL` (`SUPABASE_URL`)
   - `anon public` key (`SUPABASE_ANON_KEY`)
   - `service_role` key (`SUPABASE_SERVICE_ROLE_KEY`) — **keep strictly in `backend/.env`, never in `frontend/`**.
5. Storage bucket `vyra-meeting-assets` is created as a **private** bucket by the migration SQL (25 MB limit per object, signed URLs issued only to verified meeting members).
