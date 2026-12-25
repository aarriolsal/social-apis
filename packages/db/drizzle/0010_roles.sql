CREATE TABLE "roles" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"permissions" text[] DEFAULT '{}'::text[] NOT NULL,
	"built_in" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- The built-in roles (users already have one of them). The administrator has every
-- permission whatever its list says; the user one is what a new user gets.
INSERT INTO "roles" ("id", "name", "description", "permissions", "built_in") VALUES
	('admin', 'Administrador', '', '{}', true),
	('user', 'Usuario', '', '{network.*,archive.view,stats.view,collect.view,collect.manage,explorer.view,accounts.connect}', true)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
UPDATE "users" SET "role" = 'user' WHERE "role" NOT IN ('admin', 'user');
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_role_roles_id_fk" FOREIGN KEY ("role") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE cascade;