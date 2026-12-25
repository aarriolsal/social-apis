// The auth service's own database (social_apis_auth): passwords, second factors, sessions and
// links. Nothing here can be used if read: passwords are Argon2id, tokens are their SHA-256,
// TOTP secrets are encrypted with a key that isn't in the database.

import { bigserial, boolean, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const when = (name: string) => timestamp(name, { withTimezone: true })

// One per user who has a password (the users themselves are the users service's).
export const credentials = pgTable('credentials', {
  userId: uuid('user_id').primaryKey(),
  passwordHash: text('password_hash').notNull(),
  changedAt: when('changed_at').notNull().defaultNow(),
})

// Their second factor: the secret (AES-256-GCM, bound to the user), confirmed once a code
// from the app worked, and the last 30-second step used (a code never works twice).
export const totp = pgTable('totp', {
  userId: uuid('user_id').primaryKey(),
  secret: text('secret').notNull(),
  confirmedAt: when('confirmed_at'),
  lastStep: integer('last_step').notNull().default(-1),
})

// Ten single-use codes, for when the app is lost.
export const recoveryCodes = pgTable(
  'recovery_codes',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: uuid('user_id').notNull(),
    codeHash: text('code_hash').notNull(),
    usedAt: when('used_at'),
  },
  (table) => [index('recovery_codes_user').on(table.userId)],
)

// A browser's session: only the hash of its token. Ends after a day unused, and in any case
// at `expiresAt` (30 days; 7 for administrators), or when revoked.
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id').notNull(),
    // How they proved who they are: pwd, otp.
    amr: text('amr').array().notNull(),
    // An administrator without a second factor: may only set it up.
    needsTotp: boolean('needs_totp').notNull().default(false),
    ip: text('ip').notNull().default(''),
    agent: text('agent').notNull().default(''),
    createdAt: when('created_at').notNull().defaultNow(),
    lastUsedAt: when('last_used_at').notNull().defaultNow(),
    expiresAt: when('expires_at').notNull(),
    revokedAt: when('revoked_at'),
    // When they last proved who they are again (password, and code if they have one): what's
    // dangerous needs it within 10 minutes.
    reauthAt: when('reauth_at'),
  },
  (table) => [index('sessions_user').on(table.userId)],
)

// Between the password and the code: good for 5 minutes, once.
export const pendingLogins = pgTable('pending_logins', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull(),
  // Wrong codes for it: after five, it's gone.
  failures: integer('failures').notNull().default(0),
  expiresAt: when('expires_at').notNull(),
  usedAt: when('used_at'),
})

// A link an administrator made for someone to choose a password: 24 hours, once.
export const resetTokens = pgTable('reset_tokens', {
  tokenHash: text('token_hash').primaryKey(),
  userId: uuid('user_id').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: when('created_at').notNull().defaultNow(),
  expiresAt: when('expires_at').notNull(),
  usedAt: when('used_at'),
})

// Every attempt to sign in, to limit them (by username as typed, and by address).
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    username: text('username').notNull(),
    ip: text('ip').notNull(),
    ok: boolean('ok').notNull(),
    at: when('at').notNull().defaultNow(),
  },
  (table) => [index('login_attempts_username').on(table.username, table.at), index('login_attempts_ip').on(table.ip, table.at)],
)

// A code shown in the profile to pair the browser extension: 10 minutes, once.
export const pairingCodes = pgTable('pairing_codes', {
  codeHash: text('code_hash').primaryKey(),
  userId: uuid('user_id').notNull(),
  expiresAt: when('expires_at').notNull(),
  usedAt: when('used_at'),
})

// A paired extension: only the hash of its token, which may only send a network's session
// (and list the accounts) for its user. Until revoked from the profile.
export const extensionTokens = pgTable(
  'extension_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id').notNull(),
    agent: text('agent').notNull().default(''),
    createdAt: when('created_at').notNull().defaultNow(),
    lastUsedAt: when('last_used_at').notNull().defaultNow(),
    revokedAt: when('revoked_at'),
  },
  (table) => [index('extension_tokens_user').on(table.userId)],
)
