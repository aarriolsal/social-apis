// Who is using the app and whether there is a database (/api/me): asked once, shared by
// the library, the preferences, the menu and the profile.

export type Role = 'admin' | 'user'

// As /api/me and /api/admin/users answer it (packages/db `User`).
export type AppUser = {
  id: string
  username: string
  name: string
  role: Role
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
    .then((response) => (response.ok ? (response.json() as Promise<Me>) : NONE))
    .catch(() => NONE))
