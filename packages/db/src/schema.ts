// The database's tables (PostgreSQL), as Drizzle describes them. Changing this file and
// running `bun run generate` writes the migration (drizzle/); it is applied on startup.

import { sql } from 'drizzle-orm'
import { bigserial, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

// People using the app. Until there is a login, everything belongs to the default user;
// with one, each request's user comes from its session and nothing here changes.
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    // Preferences of the person (not of a device), e.g. the trends' language.
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('users_one_default')
      .on(table.isDefault)
      .where(sql`${table.isDefault}`),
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
    visitedAt: timestamp('visited_at', { withTimezone: true }).notNull().defaultNow(),
    count: integer('count').notNull().default(1),
  },
  (table) => [
    uniqueIndex('visits_item').on(table.userId, table.network, table.kind, sql`lower(${table.key})`),
    index('visits_by_user').on(table.userId, table.visitedAt),
  ],
)
