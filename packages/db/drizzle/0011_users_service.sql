-- The users and the roles move to the users service's own database (apps/users, brought with
-- its import.ts). Nothing is deleted here: the tables stay as legacy_users and legacy_roles,
-- to go back if needed, and what pointed to them (by id) keeps its ids, now without a foreign
-- key (a user's removal reaches here as an event).
ALTER TABLE "app_settings" DROP CONSTRAINT IF EXISTS "app_settings_updated_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT IF EXISTS "audit_log_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "follows" DROP CONSTRAINT IF EXISTS "follows_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "visits" DROP CONSTRAINT IF EXISTS "visits_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "users" RENAME TO "legacy_users";
--> statement-breakpoint
ALTER TABLE "roles" RENAME TO "legacy_roles";
