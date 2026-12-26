// The users service's configuration, from its environment. Read when asked (the tests change
// it), checked like every configuration (`readConfig`). Passwords are files, never values.
import { readConfig } from '@social-apis/runtime'

export const usersConfig = () =>
  readConfig((env) => ({
    databaseUrl: env.string('DATABASE_URL', undefined),
    databasePasswordFile: env.string('DATABASE_PASSWORD_FILE', undefined),
    // The main database, where the users were before this service (import.ts, once).
    legacyDatabaseUrl: env.string('LEGACY_DATABASE_URL', 'postgres://social_apis@db:5432/social_apis'),
    legacyDatabasePasswordFile: env.string('LEGACY_DATABASE_PASSWORD_FILE', '/run/secrets/main_db_password'),
  }))
