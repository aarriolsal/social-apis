// The jobs' settings changed from the web (each overrides its environment variable).
import { sql } from 'drizzle-orm'
import { rowsAs, type Database } from './client'

export const readSettings = async (db: Database) => {
  const rows = await db.execute<{ key: string; value: unknown }>(sql`SELECT key, value FROM job_settings`)
  return Object.fromEntries(rowsAs<{ key: string; value: unknown }>(rows).map((row) => [row.key, row.value]))
}

export const saveSettings = async (db: Database, values: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(values))
    await db.execute(sql`
      INSERT INTO job_settings (key, value) VALUES (${key}, ${JSON.stringify(value)}::text::jsonb)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`)
}
