// The database's tables (PostgreSQL), as Drizzle describes them. Changing this file and
// running `bun run generate` writes the migration (drizzle/); it is applied on startup.

import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

// What each kind of user may do: the permissions of @social-apis/core (`permissions.ts`).
// `admin` and `user` are built in (always there); `admin` has every permission whatever
// `permissions` says, and can't be changed.
export const roles = pgTable('roles', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  permissions: text('permissions')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  builtIn: boolean('built_in').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// People using the app. Until there is a login, every request is the default user's (an
// administrator); with one, each request's user comes from its session and nothing here
// changes. The administrators manage the app (/admin) and see every user's data.
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Unique (ignoring case): what they'll type to sign in, shown as @username.
    username: text('username').notNull(),
    name: text('name').notNull(),
    // Its role (roles.id): a role in use can't be removed.
    role: text('role')
      .notNull()
      .default('user')
      .references(() => roles.id, { onUpdate: 'cascade', onDelete: 'restrict' }),
    isDefault: boolean('is_default').notNull().default(false),
    // A disabled user keeps their data but can't use the app.
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    // Preferences of the person (not of a device), e.g. the trends' language.
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('users_one_default')
      .on(table.isDefault)
      .where(sql`${table.isDefault}`),
    uniqueIndex('users_username').on(sql`lower(${table.username})`),
  ],
)

// What an item of a network is: a profile, a post, a hashtag, a search, a place, a
// community… `key` identifies it within its network and kind (username, code, tag…).
const item = {
  network: text('network').notNull(),
  kind: text('kind').notNull(),
  key: text('key').notNull(),
  // How to show it without asking the network again.
  label: text('label').notNull(),
  sublabel: text('sublabel'),
  image: text('image'),
  path: text('path').notNull(),
}

// What each user follows («Seguidos»). The same item once per user (keys ignore case).
export const follows = pgTable(
  'follows',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...item,
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    // When the user last saw what it published (its page, or «Siguiendo»): what came after is new.
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('follows_item').on(table.userId, table.network, table.kind, sql`lower(${table.key})`),
    index('follows_by_user').on(table.userId, table.createdAt),
  ],
)

// What each user opened («Historial»): one row per item, with its last visit and how many.
export const visits = pgTable(
  'visits',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...item,
    // The network account (its @name) a search was made with, if one was connected.
    account: text('account'),
    visitedAt: timestamp('visited_at', { withTimezone: true }).notNull().defaultNow(),
    count: integer('count').notNull().default(1),
  },
  (table) => [
    uniqueIndex('visits_item').on(table.userId, table.network, table.kind, sql`lower(${table.key})`),
    index('visits_by_user').on(table.userId, table.visitedAt),
  ],
)

// ---------------------------------------------------------------- content (shared by all users)
// What passed through the APIs (see ProfileRecord / PostRecord in @social-apis/core/server).

const tsvector = customType<{ data: string }>({ dataType: () => 'tsvector' })

const firstSeen = () => timestamp('first_seen', { withTimezone: true }).notNull().defaultNow()
const lastSeen = () => timestamp('last_seen', { withTimezone: true }).notNull().defaultNow()

// Profiles, channels… of any network, once per network and @name (ignoring case).
export const profiles = pgTable(
  'profiles',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    network: text('network').notNull(),
    username: text('username').notNull(),
    externalId: text('external_id'),
    name: text('name'),
    bio: text('bio'),
    avatarUrl: text('avatar_url'),
    url: text('url'),
    verified: boolean('verified'),
    followers: bigint('followers', { mode: 'number' }),
    following: bigint('following', { mode: 'number' }),
    postsCount: bigint('posts_count', { mode: 'number' }),
    firstSeen: firstSeen(),
    lastSeen: lastSeen(),
  },
  (table) => [
    uniqueIndex('profiles_item').on(table.network, sql`lower(${table.username})`),
    // Similar names: «nasa» finds «NASA_es» and «NASA Spaceflight».
    index('profiles_names').using('gin', sql`f_unaccent(lower(${table.username} || ' ' || coalesce(${table.name}, ''))) gin_trgm_ops`),
  ],
)

// Posts, videos, messages… of any network, once per network and id.
export const posts = pgTable(
  'posts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    network: text('network').notNull(),
    externalId: text('external_id').notNull(),
    profileId: bigint('profile_id', { mode: 'number' }).references(() => profiles.id, { onDelete: 'set null' }),
    authorUsername: text('author_username'),
    authorName: text('author_name'),
    text: text('text').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }),
    url: text('url'),
    // Where it opens in the app.
    path: text('path').notNull(),
    media: jsonb('media').$type<{ type: string; url: string | null; thumbnail_url: string | null }[]>().notNull().default([]),
    likes: bigint('likes', { mode: 'number' }),
    replies: bigint('replies', { mode: 'number' }),
    reposts: bigint('reposts', { mode: 'number' }),
    views: bigint('views', { mode: 'number' }),
    // Words of the text and its author, without accents: what the search looks in.
    search: tsvector('search').generatedAlwaysAs(
      sql`to_tsvector('simple', f_unaccent(coalesce(text, '') || ' ' || coalesce(author_username, '') || ' ' || coalesce(author_name, '')))`,
    ),
    firstSeen: firstSeen(),
    lastSeen: lastSeen(),
    // A followed profile's post that its list stopped showing: when its own page first
    // answered «not found», and when a second check (an hour later at least) confirmed it.
    missingAt: timestamp('missing_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('posts_item').on(table.network, table.externalId),
    index('posts_deleted')
      .on(table.deletedAt)
      .where(sql`deleted_at IS NOT NULL`),
    index('posts_search').using('gin', table.search),
    index('posts_by_date').on(table.createdAt),
    index('posts_by_profile').on(table.profileId, table.createdAt),
  ],
)

export const hashtags = pgTable('hashtags', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  // Without «#», lower case and without accents: #Otán and #otan are one.
  tag: text('tag').notNull().unique(),
})

export const postHashtags = pgTable(
  'post_hashtags',
  {
    postId: bigint('post_id', { mode: 'number' })
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    hashtagId: bigint('hashtag_id', { mode: 'number' })
      .notNull()
      .references(() => hashtags.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.postId, table.hashtagId] }), index('post_hashtags_by_tag').on(table.hashtagId)],
)

// @names a post mentions (on its own network).
export const postMentions = pgTable(
  'post_mentions',
  {
    postId: bigint('post_id', { mode: 'number' })
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    username: text('username').notNull(),
  },
  (table) => [primaryKey({ columns: [table.postId, table.username] }), index('post_mentions_by_name').on(sql`lower(${table.username})`)],
)

// Addresses a post links to, and their domain (to see which sites are shared).
export const postLinks = pgTable(
  'post_links',
  {
    postId: bigint('post_id', { mode: 'number' })
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    url: text('url').notNull(),
    domain: text('domain').notNull(),
  },
  (table) => [primaryKey({ columns: [table.postId, table.url] }), index('post_links_by_domain').on(table.domain)],
)

// A profile's or a post's figures over time (at most one per hour each).
export const metricSnapshots = pgTable(
  'metric_snapshots',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    profileId: bigint('profile_id', { mode: 'number' }).references(() => profiles.id, { onDelete: 'cascade' }),
    postId: bigint('post_id', { mode: 'number' }).references(() => posts.id, { onDelete: 'cascade' }),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    followers: bigint('followers', { mode: 'number' }),
    following: bigint('following', { mode: 'number' }),
    postsCount: bigint('posts_count', { mode: 'number' }),
    likes: bigint('likes', { mode: 'number' }),
    replies: bigint('replies', { mode: 'number' }),
    reposts: bigint('reposts', { mode: 'number' }),
    views: bigint('views', { mode: 'number' }),
  },
  (table) => [index('metric_snapshots_profile').on(table.profileId, table.at), index('metric_snapshots_post').on(table.postId, table.at)],
)

// What a post belongs to besides its author: a tag page, a place, a community… (the same
// kind and key users follow), so «Para ti» finds it.
export const postSources = pgTable(
  'post_sources',
  {
    postId: bigint('post_id', { mode: 'number' })
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    network: text('network').notNull(),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.network, table.kind, table.key] }),
    index('post_sources_item').on(table.network, table.kind, sql`lower(${table.key})`),
  ],
)

// ---------------------------------------------------------------- background jobs

// Something to bring up to date regularly: what users follow, and the channels of an index
// (given by hand or found in kept posts). The worker takes the due ones (see jobs.ts).
export const crawlTargets = pgTable(
  'crawl_targets',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    network: text('network').notNull(),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    // follow: someone follows it; seed: added to the index by hand; discovered: found in posts;
    // schedule: a collection set up by hand (its kind is a network's collector or item kind).
    source: text('source').notNull(),
    // A collection's name and the values it was set up with (see Collector in core).
    name: text('name'),
    params: jsonb('params').$type<Record<string, string>>().notNull().default({}),
    // active, pending (discovered, not checked yet), rejected (doesn't qualify) or paused.
    state: text('state').notNull().default('active'),
    intervalMinutes: integer('interval_minutes').notNull(),
    nextRun: timestamp('next_run', { withTimezone: true }).notNull().defaultNow(),
    lastRun: timestamp('last_run', { withTimezone: true }),
    lastOk: timestamp('last_ok', { withTimezone: true }),
    lastError: text('last_error'),
    // Failures in a row: each one doubles the wait (up to a day).
    fails: integer('fails').notNull().default(0),
    // Where going back in its history goes on (an index's older pages).
    cursor: jsonb('cursor').$type<{ before?: number | null; pages?: number }>().notNull().default({}),
    // Why it was found, as a code the web translates (not_found, mentioned_by:<username>…).
    note: text('note'),
    size: bigint('size', { mode: 'number' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // A collection may ask for the same as a followed item, so they're unique apart.
    uniqueIndex('crawl_targets_item')
      .on(table.network, table.kind, sql`lower(${table.key})`)
      .where(sql`source <> 'schedule'`),
    uniqueIndex('crawl_targets_schedule')
      .on(table.network, table.kind, sql`lower(${table.key})`)
      .where(sql`source = 'schedule'`),
    index('crawl_targets_due').on(table.state, table.nextRun),
  ],
)

// Each time a job ran: for the activity page and how much each collection brings.
export const crawlRuns = pgTable(
  'crawl_runs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    targetId: bigint('target_id', { mode: 'number' }).references(() => crawlTargets.id, { onDelete: 'set null' }),
    network: text('network').notNull(),
    kind: text('kind').notNull(),
    key: text('key').notNull(),
    source: text('source').notNull(),
    name: text('name'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    durationMs: integer('duration_ms').notNull(),
    ok: boolean('ok').notNull(),
    // Posts in the answers (new or seen again).
    posts: integer('posts').notNull().default(0),
    error: text('error'),
  },
  (table) => [index('crawl_runs_started').on(table.startedAt), index('crawl_runs_target').on(table.targetId, table.startedAt)],
)

// The jobs' settings changed from the web (each overrides its environment variable).
export const jobSettings = pgTable('job_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// The app's settings changed from the administration (networks or endpoints turned off…).
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
})

// What the administrators did, and whether it worked: who (kept by name too, in case the
// user is removed), what, on what, and its details (never secrets).
export const auditLog = pgTable(
  'audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    username: text('username').notNull(),
    action: text('action').notNull(),
    target: text('target'),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    ok: boolean('ok').notNull(),
  },
  (table) => [index('audit_log_at').on(table.at)],
)
