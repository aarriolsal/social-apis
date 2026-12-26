// On the server, for the first administrator's password and for an administrator locked out
// (lost phone and recovery codes): a one-time link to choose a password, valid 24 hours. With
// --remove-totp, their second factor goes too (an administrator sets it up again on signing
// in). Their sessions end. Run inside the auth container (its database and its bus credential):
//
//   docker compose exec auth bun run apps/auth/src/reset.ts <username> [--remove-totp]
//
// The link is printed only here, for whoever runs it; the base is PUBLIC_URL.

import { AUTH_SERVICE } from '@social-apis/contracts'
import { connectBus } from '@social-apis/service-kit'
import { errorMessage, logToStderr } from '@social-apis/runtime'
import { authConfig } from './config'
import { openAuthDatabase } from './db'
import { createLogin } from './login'
import { readKey } from './secrets'
import { usersOverBus } from './users'

logToStderr()
const [username, ...flags] = process.argv.slice(2)
if (!username || flags.some((flag) => flag !== '--remove-totp')) {
  console.error('Usage: reset.ts <username> [--remove-totp]')
  process.exit(2)
}

const bus = connectBus({ service: AUTH_SERVICE })
if (!bus) {
  console.error('No bus (NATS_URL, NATS_NKEY_FILE)')
  process.exit(1)
}
const { db, close } = await openAuthDatabase()
try {
  const users = usersOverBus(bus)
  const user = await users.lookup(username.replace(/^@/, ''))
  if (!user) throw new Error(`There is no user @${username.replace(/^@/, '')}`)
  if (user.disabled_at) throw new Error(`@${user.username} is disabled; enable them first`)
  const login = createLogin({ db, users, totpKey: readKey(authConfig().totpKeyFile) })
  if (flags.includes('--remove-totp')) await login.totpRemove({ user_id: user.id })
  const { token, expires_at } = await login.resetCreate({ user_id: user.id, by: user.id })
  const base = authConfig().publicUrl
  // In the fragment: never sent to the server, so never in a log or a Referer.
  console.log(`Link for @${user.username} (once, until ${expires_at}):\n${base}/reset#${token}`)
} catch (error) {
  console.error(errorMessage(error))
  process.exitCode = 1
} finally {
  await close()
  await bus.close()
}
