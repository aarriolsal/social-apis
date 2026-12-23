CREATE TABLE "hashtags" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tag" text NOT NULL,
	CONSTRAINT "hashtags_tag_unique" UNIQUE("tag")
);
--> statement-breakpoint
CREATE TABLE "metric_snapshots" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"profile_id" bigint,
	"post_id" bigint,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"followers" bigint,
	"following" bigint,
	"posts_count" bigint,
	"likes" bigint,
	"replies" bigint,
	"reposts" bigint,
	"views" bigint
);
--> statement-breakpoint
CREATE TABLE "post_hashtags" (
	"post_id" bigint NOT NULL,
	"hashtag_id" bigint NOT NULL,
	CONSTRAINT "post_hashtags_post_id_hashtag_id_pk" PRIMARY KEY("post_id","hashtag_id")
);
--> statement-breakpoint
CREATE TABLE "post_links" (
	"post_id" bigint NOT NULL,
	"url" text NOT NULL,
	"domain" text NOT NULL,
	CONSTRAINT "post_links_post_id_url_pk" PRIMARY KEY("post_id","url")
);
--> statement-breakpoint
CREATE TABLE "post_mentions" (
	"post_id" bigint NOT NULL,
	"username" text NOT NULL,
	CONSTRAINT "post_mentions_post_id_username_pk" PRIMARY KEY("post_id","username")
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"external_id" text NOT NULL,
	"profile_id" bigint,
	"author_username" text,
	"author_name" text,
	"text" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone,
	"url" text,
	"path" text NOT NULL,
	"media" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"likes" bigint,
	"replies" bigint,
	"reposts" bigint,
	"views" bigint,
	"search" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', f_unaccent(coalesce(text, '') || ' ' || coalesce(author_username, '') || ' ' || coalesce(author_name, '')))) STORED,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"network" text NOT NULL,
	"username" text NOT NULL,
	"external_id" text,
	"name" text,
	"bio" text,
	"avatar_url" text,
	"url" text,
	"verified" boolean,
	"followers" bigint,
	"following" bigint,
	"posts_count" bigint,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "metric_snapshots" ADD CONSTRAINT "metric_snapshots_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "metric_snapshots" ADD CONSTRAINT "metric_snapshots_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_hashtags" ADD CONSTRAINT "post_hashtags_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_hashtags" ADD CONSTRAINT "post_hashtags_hashtag_id_hashtags_id_fk" FOREIGN KEY ("hashtag_id") REFERENCES "public"."hashtags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_links" ADD CONSTRAINT "post_links_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_mentions" ADD CONSTRAINT "post_mentions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "metric_snapshots_profile" ON "metric_snapshots" USING btree ("profile_id","at");--> statement-breakpoint
CREATE INDEX "metric_snapshots_post" ON "metric_snapshots" USING btree ("post_id","at");--> statement-breakpoint
CREATE INDEX "post_hashtags_by_tag" ON "post_hashtags" USING btree ("hashtag_id");--> statement-breakpoint
CREATE INDEX "post_links_by_domain" ON "post_links" USING btree ("domain");--> statement-breakpoint
CREATE INDEX "post_mentions_by_name" ON "post_mentions" USING btree (lower("username"));--> statement-breakpoint
CREATE UNIQUE INDEX "posts_item" ON "posts" USING btree ("network","external_id");--> statement-breakpoint
CREATE INDEX "posts_search" ON "posts" USING gin ("search");--> statement-breakpoint
CREATE INDEX "posts_by_date" ON "posts" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "posts_by_profile" ON "posts" USING btree ("profile_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_item" ON "profiles" USING btree ("network",lower("username"));--> statement-breakpoint
CREATE INDEX "profiles_names" ON "profiles" USING gin (f_unaccent(lower("username" || ' ' || coalesce("name", ''))) gin_trgm_ops);