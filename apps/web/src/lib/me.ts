// Who is using the app and whether there is a database (/api/me): asked once, shared by
// the library, the preferences and the profile.

export type MeUser = { id: string; name: string; is_default: boolean; settings: Record<string, unknown> }
export type Me = { user: MeUser | null; database: boolean }

const NONE: Me = { user: null, database: false }
let pending: Promise<Me> | null = null

export const loadMe = (): Promise<Me> =>
  (pending ??= fetch('/api/me')
    .then((response) => (response.ok ? (response.json() as Promise<Me>) : NONE))
    .catch(() => NONE))
