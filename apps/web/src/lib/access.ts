// What the user's role lets them do (/api/me), known before the app loads (main.tsx), so the
// menu, the routes and the networks' list leave out what they can't use. The server checks it
// too (apps/api access.ts): this only hides what would answer 403.
import { allows, opensAdministration, type Permission } from '@social-apis/core'
import { loadMe } from './me'

// `null`: everything (no database, so no users nor roles; or the server didn't answer).
let granted: readonly string[] | null = null

export const loadAccess = async () => {
  const me = await loadMe()
  granted = me.database && me.user ? (me.user.permissions ?? []) : null
}

export const may = (permission: Permission) => granted === null || allows(granted, permission)

// Whether they may enter the administration (some of its permissions).
export const mayAdminister = () => granted === null || opensAdministration(granted)
