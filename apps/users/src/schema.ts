// The users service's own database (social_apis_users): who each user is, what each role
// allows, and the events still to send (the outbox).

import { sql } from 'drizzle-orm'
import { bigserial, boolean, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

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
// administrator).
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

// Events written in the same transaction as the change they tell, and sent from here (in
// order, until JetStream has each): a change is never left without its event, even if the bus
// was down when it happened.
export const outbox = pgTable('outbox', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  subject: text('subject').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
})
