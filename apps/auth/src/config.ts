// The auth service's configuration, from its environment. Read when asked (the tests change
// it), checked like every configuration (`readConfig`). Its secrets are files, never values.
import { readConfig } from '@social-apis/runtime'

export const authConfig = () =>
  readConfig((env) => ({
    databaseUrl: env.string('DATABASE_URL', undefined),
    databasePasswordFile: env.string('DATABASE_PASSWORD_FILE', undefined),
    // The key that encrypts the second factors (bun run auth:setup).
    totpKeyFile: env.string('TOTP_KEY_FILE', '/run/secrets/totp_key'),
    // Where the app is seen from outside, for the reset links.
    publicUrl: env.url('PUBLIC_URL', 'http://localhost:3010'),
  }))
