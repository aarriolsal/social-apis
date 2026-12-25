import { useSyncExternalStore } from 'react'
import { t } from './i18n'
import { loadMe, type AppUser, type Role } from './me'

// Who uses the app: the server says (/api/me). There's no login yet (on purpose): it's
// always the default user, an administrator. With one, the server will answer the signed-in
// user and nothing here changes.

export type { AppUser, Role }

// A role's name: the built-in ones in the app's language, the others as they were named.
export const roleName = (id: Role, name?: string) => (id === 'admin' ? t('roles.admin') : id === 'user' ? t('roles.user') : (name ?? id))

// Until the server answers, and without a database: the default user, as the server creates it.
const DEFAULT: AppUser = {
  id: '',
  username: 'admin',
  name: 'Admin',
  role: 'admin',
  is_default: true,
  disabled_at: null,
  created_at: '',
  settings: {},
}

let current = DEFAULT
const listeners = new Set<() => void>()
let started = false

const subscribe = (listener: () => void) => {
  if (!started) {
    started = true
    void loadMe().then((me) => {
      if (!me.user) return
      current = me.user
      for (const each of listeners) each()
    })
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useCurrentUser = (): AppUser => useSyncExternalStore(subscribe, () => current)
