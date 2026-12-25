// Which buckets there are and what each service's key may do in them: scripts/garage-setup.ts
// gives exactly this. Making and deleting copies is only the backup service's; the gateway
// reads them (to list and download).

export const BACKUPS_BUCKET = 'backups'

export const BUCKETS = [BACKUPS_BUCKET] as const

export type Rights = 'read' | 'read-write'

export const STORAGE_ACCESS: Record<string, Partial<Record<(typeof BUCKETS)[number], Rights>>> = {
  backup: { [BACKUPS_BUCKET]: 'read-write' },
  gateway: { [BACKUPS_BUCKET]: 'read' },
}
