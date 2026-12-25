CREATE TABLE "media_copies" (
	"url_hash" text PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"url" text NOT NULL,
	"state" text NOT NULL,
	"key" text,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"content_type" text,
	"note" text,
	"attempts" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "media_copies_saved" ON "media_copies" USING btree ("state","created_at");