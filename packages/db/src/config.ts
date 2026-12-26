// Where the database is, from the environment. Read when asked (the tests change it), checked
// like every configuration (`readConfig`). The password is in a file, never in a variable.
import { readConfig } from '@social-apis/runtime'

export const databaseConfig = () =>
  readConfig((env) => ({
    url: env.string('DATABASE_URL', undefined),
    passwordFile: env.string('DATABASE_PASSWORD_FILE', undefined),
  }))
