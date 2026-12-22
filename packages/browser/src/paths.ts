import { chmodSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Where the app keeps what must not be in the repository: browser profiles with the
// account sessions, account metadata and the app's own password hash.
export const DATA_DIR = process.env.DATA_DIR ?? join(process.env.XDG_DATA_HOME ?? join(homedir(), '.local', 'share'), 'social-apis')

// A directory only this user can read.
export const privateDir = (dir: string) => {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  chmodSync(dir, 0o700)
  return dir
}

export const profilesDir = () => privateDir(join(privateDir(DATA_DIR), 'browser-profiles'))
