CREATE TABLE "crawl_targets" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"source" text NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"interval_minutes" integer NOT NULL,
	"next_run" timestamp with time zone DEFAULT now() NOT NULL,
	"last_run" timestamp with time zone,
	"last_ok" timestamp with time zone,
	"last_error" text,
	"fails" integer DEFAULT 0 NOT NULL,
	"cursor" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"note" text,
	"size" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_sources" (
	"post_id" bigint NOT NULL,
	"network" text NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	CONSTRAINT "post_sources_post_id_network_kind_key_pk" PRIMARY KEY("post_id","network","kind","key")
);
--> statement-breakpoint
ALTER TABLE "post_sources" ADD CONSTRAINT "post_sources_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "crawl_targets_item" ON "crawl_targets" USING btree ("network","kind",lower("key"));--> statement-breakpoint
CREATE INDEX "crawl_targets_due" ON "crawl_targets" USING btree ("state","next_run");--> statement-breakpoint
CREATE INDEX "post_sources_item" ON "post_sources" USING btree ("network","kind",lower("key"));