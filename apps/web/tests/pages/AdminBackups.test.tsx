import { expect, mock, test } from 'bun:test'
import type { AdminDatabase } from '../../src/lib/admin'
import { withDom } from '../dom'
import { answerPaths } from './answers'

const load = withDom(async () => ({
  ...(await import('../../src/pages/AdminBackups')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))
const answer = answerPaths()

const database = (part: Partial<AdminDatabase>): AdminDatabase => ({
  name: 'social_apis',
  bytes: 1000,
  tables: [],
  backups_available: true,
  backups: [],
  backups_error: null,
  ...part,
})
const BACKUP = { name: 'daily-2026-01-01.sql.age', bytes: 2048, created_at: '2026-01-01T03:00:00Z', label: 'daily' }

test('each copy: why it was made, a link to download it, and deleting it after asking', async () => {
  const { Backups, render, within, fireEvent, cleanup, waitFor, t } = load()
  const spy = answer({ [`/api/admin/database/backups/${encodeURIComponent(BACKUP.name)}`]: { ok: true } })
  const screen = within(document.body)
  const onChange = mock(() => {})
  render(<Backups data={database({ backups: [BACKUP] })} onChange={onChange} />)
  expect(screen.getByText(new RegExp(t('admin.db.labels.daily')))).toBeTruthy()
  expect(screen.getByRole('link', { name: t('admin.db.download') }).getAttribute('download')).toBe(BACKUP.name)
  fireEvent.click(screen.getByRole('button', { name: t('admin.db.deleteBackup') }))
  const dialog = [...document.querySelectorAll('dialog')].find((item) => item.open)
  if (!dialog) throw new Error('no confirmation')
  fireEvent.click(within(dialog).getByRole('button', { name: t('admin.db.deleteBackup') }))
  await waitFor(() => expect(onChange).toHaveBeenCalled())
  expect(spy.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true)
  cleanup()
})

test('without storage there is no button to make one, and its error is shown', () => {
  const { Backups, render, within, cleanup, t } = load()
  const screen = within(document.body)
  render(<Backups data={database({ backups_available: false, backups_error: 'down' })} onChange={() => {}} />)
  expect(screen.queryByRole('button', { name: new RegExp(t('admin.db.backupNow')) })).toBeNull()
  expect(screen.getByRole('alert').textContent).toBe(t('admin.db.backupsError', { error: 'down' }))
  cleanup()
})

test('making a copy asks the server and then reloads', async () => {
  const { Backups, render, within, fireEvent, cleanup, waitFor, t } = load()
  answer({ '/api/admin/database/backups': { ok: true } })
  const screen = within(document.body)
  const onChange = mock(() => {})
  render(<Backups data={database({})} onChange={onChange} />)
  expect(screen.getByText(t('admin.db.noBackupsYet'))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: new RegExp(t('admin.db.backupNow')) }))
  await waitFor(() => expect(onChange).toHaveBeenCalled())
  cleanup()
})
