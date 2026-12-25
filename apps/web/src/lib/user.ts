import { t } from './i18n'
// Who uses the app. There's no login yet (on purpose): everyone is this administrator. When
// there is one, `useCurrentUser` will return the signed-in user instead; the rest stays.

export type Role = 'admin' | 'user'

export type AppUser = {
  // Unique, as typed to sign in (shown as @username).
  username: string
  // How the user is called, as they wrote it.
  name: string
  role: Role
}

export const ROLE_LABEL: Record<Role, string> = { admin: t('roles.admin'), user: t('roles.user') }

const ADMIN: AppUser = { username: 'admin', name: 'Admin', role: 'admin' }

export const useCurrentUser = (): AppUser => ADMIN
