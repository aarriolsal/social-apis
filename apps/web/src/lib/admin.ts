// The administration's API (/api/admin): only administrators get answers (403 for others).

export const ADMIN_PATH = '/api/admin'

export const adminApi = {
  overview: () => `${ADMIN_PATH}/overview`,
  audit: (before?: number) => `${ADMIN_PATH}/audit${before ? `?before=${before}` : ''}`,
}

export type AdminOverview = {
  started_at: string
  runtime: string
  in_process: string[]
  services: Record<string, 'ok' | 'down'>
  database: { bytes: number; tables: number }
  users: { total: number; admins: number; disabled: number }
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
