-- Register the anon EXECUTE revokes from #130 and #131 and the covering
-- FK indexes from #134 (item 5).
--
-- These changes were already applied to the live database on 03/12/2026
-- via the Supabase MCP write connection, at the request of the project
-- owner. This migration only records them in the repo, so the database
-- and the repo agree again. Re-applying it is a no-op: revoking a grant
-- that does not exist only warns, and both indexes use IF NOT EXISTS.
--
-- Deliberately NOT included here: `protect_message_read_state()` still
-- has EXECUTE for `anon` in the live database. It was out of the approved
-- scope for this migration; see issue #131 for the follow-up.
--
-- Issues: #130, #131, #134.
-- Apply with the Supabase SQL editor, or:
--   psql "$DATABASE_URL" -f migrations/0019_fix_anon_execute_grants.sql

REVOKE EXECUTE ON FUNCTION public.bump_conversation_activity() FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_or_create_conversation(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_chat_conversations(INTEGER, INTEGER) FROM anon;
REVOKE EXECUTE ON FUNCTION public.replace_product_images(UUID, JSONB) FROM anon;

CREATE INDEX IF NOT EXISTS favorites_product_id_idx
  ON public.favorites (product_id);

CREATE INDEX IF NOT EXISTS messages_sender_id_idx
  ON public.messages (sender_id);
