CREATE TABLE "crawl_runs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"target_id" bigint,
	"network" text NOT NULL,
	"kind" text NOT NULL,
	"key" text NOT NULL,
	"source" text NOT NULL,
	"name" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_ms" integer NOT NULL,
	"ok" boolean NOT NULL,
	"posts" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "job_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "crawl_targets_item";--> statement-breakpoint
ALTER TABLE "crawl_targets" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "crawl_targets" ADD COLUMN "params" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "crawl_runs" ADD CONSTRAINT "crawl_runs_target_id_crawl_targets_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."crawl_targets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "crawl_runs_started" ON "crawl_runs" USING btree ("started_at");--> statement-breakpoint
CREATE INDEX "crawl_runs_target" ON "crawl_runs" USING btree ("target_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "crawl_targets_schedule" ON "crawl_targets" USING btree ("network","kind",lower("key")) WHERE source = 'schedule';--> statement-breakpoint
CREATE UNIQUE INDEX "crawl_targets_item" ON "crawl_targets" USING btree ("network","kind",lower("key")) WHERE source <> 'schedule';