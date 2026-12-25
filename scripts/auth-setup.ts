// The auth service's own secret: the key its users' second factors (TOTP secrets) are
// encrypted with in its database. 32 random bytes as hex, in a file readable only by its owner,
// made once and never printed. Losing it means everyone sets up their second factor again
// (an administrator removes it: `reset.ts --remove-totp`); it's never in a backup of the
// database, so a stolen copy can't be used.
//
//   bun run auth:setup          # AUTH_SECRETS_DIR, default ~/.local/share/social-apis/auth

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dir = process.env.AUTH_SECRETS_DIR ?? join(homedir(), '.local/share/social-apis/auth')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const path = join(dir, 'totp-key')
if (existsSync(path)) console.log(`  = totp-key`)
else {
  writeFileSync(path, `${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex')}\n`, { mode: 0o600 })
  console.log(`  + totp-key`)
}
console.log(`Auth secrets ready in ${dir}`)
