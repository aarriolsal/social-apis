// Who is using the app and whether there is a database (/api/me): asked once, shared by
// the library, the preferences, the menu and the profile.

import { ownAnswer } from './api'
// A role's id: 'admin', 'user' or one made in the administration.
export type Role = string

// As /api/me and /api/admin/users answer it (packages/db `User`); /api/me adds the role's name
// and what it allows (apps/api auth.ts `CurrentUser`).
export type AppUser = {
  id: string
  username: string
  name: string
  role: Role
  role_name?: string
  permissions?: string[]
  is_default: boolean
  disabled_at: string | null
  created_at: string
  settings: Record<string, unknown>
}
export type Me = { user: AppUser | null; database: boolean }

const NONE: Me = { user: null, database: false }
let pending: Promise<Me> | null = null

export const loadMe = (): Promise<Me> =>
  (pending ??= fetch('/api/me')
    .then((response) => (response.ok ? response.json().then((data) => ownAnswer<Me>(data)) : NONE))
    .catch(() => NONE))
