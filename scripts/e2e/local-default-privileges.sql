-- Local Supabase grants the `postgres` role narrower default privileges in the
-- `public` schema than a hosted project does. The versioned migrations rely on
-- the hosted defaults, so the ephemeral E2E database must mirror them before
-- those migrations create their tables. RLS remains the authorization boundary;
-- these grants only make the public schema reachable to the API roles.
--
-- This file is copied into the disposable workspace as
-- `supabase/migrations/0000_e2e_default_privileges.sql`; it is never applied to
-- the repository's versioned migrations or to a remote project.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
