// The administration's API (/api/admin): only administrators get answers (403 for others).

import type { ServiceState, WatchdogEvent } from '@social-apis/contracts'
import type { AppUser, Role } from './me'
import type { NetworkLibraryItem } from './library'

export const ADMIN_PATH = '/api/admin'

export const adminApi = {
  overview: () => `${ADMIN_PATH}/overview`,
  networks: () => `${ADMIN_PATH}/networks`,
  network: (id: string) => `${ADMIN_PATH}/networks/${encodeURIComponent(id)}`,
  endpoints: (id: string) => `${ADMIN_PATH}/networks/${encodeURIComponent(id)}/endpoints`,
  users: () => `${ADMIN_PATH}/users`,
  roles: () => `${ADMIN_PATH}/roles`,
  role: (id: string) => `${ADMIN_PATH}/roles/${encodeURIComponent(id)}`,
  user: (id: string) => `${ADMIN_PATH}/users/${encodeURIComponent(id)}`,
  resetLink: (id: string) => `${ADMIN_PATH}/users/${encodeURIComponent(id)}/reset-link`,
  endSessions: (id: string) => `${ADMIN_PATH}/users/${encodeURIComponent(id)}/end-sessions`,
  removeTotp: (id: string) => `${ADMIN_PATH}/users/${encodeURIComponent(id)}/remove-totp`,
  userAccounts: (id: string) => `${ADMIN_PATH}/users/${encodeURIComponent(id)}/accounts`,
  database: () => `${ADMIN_PATH}/database`,
  emptyTable: (name: string) => `${ADMIN_PATH}/database/tables/${encodeURIComponent(name)}/empty`,
  purge: () => `${ADMIN_PATH}/database/purge`,
  content: () => `${ADMIN_PATH}/database/content`,
  reset: () => `${ADMIN_PATH}/database/reset`,
  vacuum: () => `${ADMIN_PATH}/database/vacuum`,
  media: () => `${ADMIN_PATH}/database/media`,
  emptyMedia: () => `${ADMIN_PATH}/database/media/empty`,
  backups: () => `${ADMIN_PATH}/database/backups`,
  backup: (name: string) => `${ADMIN_PATH}/database/backups/${encodeURIComponent(name)}`,
  audit: (before?: number) => `${ADMIN_PATH}/audit${before ? `?before=${before}` : ''}`,
}

// How every service is (apps/api/src/services.ts): what the watchdog says over the bus.
export type ServiceRow = {
  id: string
  state: ServiceState | 'in_process' | 'unknown'
  since: string | null
  last_seen: string | null
  started_at: string | null
  version: string | null
  memory: number | null
  instances: number
  failing: string[]
}
export type ServicesStatus = { watchdog: 'ok' | 'down' | 'off'; services: ServiceRow[]; events: WatchdogEvent[] }

export type AdminOverview = {
  started_at: string
  runtime: string
  services: ServicesStatus
  database: { bytes: number; tables: number }
  // null: the users service didn't answer.
  users: { total: number; admins: number; disabled: number } | null
  runs: { ok: number; failed: number; last: string | null }
  jobs: { enabled: boolean; paused: boolean }
}

export type AuditEntry = {
  id: number
  at: string
  user_id: string | null
  username: string
  action: string
  target: string | null
  details: Record<string, unknown>
  ok: boolean
}

export type AdminNetwork = {
  id: string
  enabled: boolean
  service: 'ok' | 'down' | 'in_process'
  endpoints: { path: string; group: string; summary: string; enabled: boolean }[]
}

export type AdminTable = { name: string; rows: number; approximate: boolean; bytes: number; emptiable: boolean; cascades: string[] }
export type Backup = { name: string; bytes: number; created_at: string; label: string }
export type AdminDatabase = {
  name: string
  bytes: number
  tables: AdminTable[]
  backups_available: boolean
  backups: Backup[]
  // Storage not answering (the copies can't be listed).
  backups_error: string | null
}

// Whether they have a password and a second factor (null: there's no login, or the auth
// service didn't answer).
export type Credentials = { password: boolean; totp: boolean } | null
export type AdminUser = AppUser & { follows: number; visits: number; credentials: Credentials }
export type AdminUserDetail = {
  user: AppUser
  credentials: Credentials
  favorites: (NetworkLibraryItem & { at: number })[]
  history: (NetworkLibraryItem & { at: number })[]
}
export type UserInput = { username: string; name: string; role: Role }

// As /api/admin/roles answers it (packages/db `RoleInfo`, with how many users have it).
export type AdminRole = {
  id: string
  name: string
  description: string
  permissions: string[]
  built_in: boolean
  locked: boolean
  users: number
  created_at: string
  updated_at: string
}
export type RoleInput = { name: string; description: string; permissions: string[] }
// What the server accepts as a username (packages/db USERNAME).
export const USERNAME = /^[a-z0-9._-]{2,32}$/i

export const validUser = (value: UserInput) => value.name.trim().length > 0 && USERNAME.test(value.username)

// The copies of the archive's photos and videos (Administración → Base de datos).
export type MediaSettings = { enabled: boolean; networks: string[] | null; videos: boolean; max_total_mb: number; max_file_mb: number }
export type MediaUsage = {
  saved: number
  bytes: number
  networks: Record<string, { saved: number; bytes: number; failed: number; skipped: number }>
}
export type AdminMedia = { available: boolean; networks?: string[]; settings?: MediaSettings; usage?: MediaUsage }
