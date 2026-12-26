import { chmodSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { accountsConfig } from './config'

// Where the app keeps what must not be in the repository: the accounts' sessions and
// metadata.
// Read each time (not once on import), so a test can point it elsewhere.
export const dataDir = () => {
  const { dataDir: given, xdgDataHome } = accountsConfig()
  return given ?? join(xdgDataHome ?? join(homedir(), '.local', 'share'), 'social-apis')
}

// A directory only this user can read.
export const privateDir = (dir: string) => {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  chmodSync(dir, 0o700)
  return dir
}
