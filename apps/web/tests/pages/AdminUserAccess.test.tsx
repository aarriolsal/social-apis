import { expect, mock, test } from 'bun:test'
import type { AppUser } from '../../src/lib/me'
import { withDom } from '../dom'
import { answerPaths } from './answers'

const load = withDom(async () => ({
  ...(await import('../../src/pages/AdminUserAccess')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))
const answer = answerPaths()

const ANA: AppUser = {
  id: 'u1',
  username: 'ana',
  name: 'Ana',
  role: 'user',
  is_default: false,
  disabled_at: null,
  created_at: '2026-01-01T00:00:00Z',
  settings: {},
}
const openDialog = () => {
  const dialog = [...document.querySelectorAll('dialog')].find((item) => item.open)
  if (!dialog) throw new Error('no dialog open')
  return dialog
}

test('without login there is nothing to manage', () => {
  const { Access, render, cleanup } = load()
  const { container } = render(<Access user={ANA} credentials={null} onChanged={() => {}} />)
  expect(container.innerHTML).toBe('')
  cleanup()
})

test('a link to choose a password is shown once, and closing it reloads the user', async () => {
  const { Access, render, within, fireEvent, cleanup, t } = load()
  answer({ '/api/admin/users/u1/reset-link': { url: 'http://localhost:3010/restablecer#token', expires_at: '2026-01-02T00:00:00Z' } })
  const screen = within(document.body)
  const onChanged = mock(() => {})
  render(<Access user={ANA} credentials={{ password: false, totp: false }} onChanged={onChanged} />)
  // No second factor: nothing to take away.
  expect(screen.queryByRole('button', { name: t('adminUsers.removeTotp') })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: t('adminUsers.firstLink') }))
  expect(await screen.findByText('http://localhost:3010/restablecer#token')).toBeTruthy()
  fireEvent.click(within(openDialog()).getByRole('button', { name: /cerrar|close/i }))
  expect(onChanged).toHaveBeenCalled()
  cleanup()
})

test('taking away a second factor asks first; ending the sessions too, and a refusal is shown', async () => {
  const { Access, render, within, fireEvent, cleanup, waitFor, t } = load()
  answer({
    '/api/admin/users/u1/remove-totp': { ok: true },
    '/api/admin/users/u1/end-sessions': () => Response.json({ error: 'unavailable', message: 'Auth no responde' }, { status: 503 }),
  })
  const screen = within(document.body)
  const onChanged = mock(() => {})
  render(<Access user={ANA} credentials={{ password: true, totp: true }} onChanged={onChanged} />)
  fireEvent.click(screen.getByRole('button', { name: t('adminUsers.removeTotp') }))
  fireEvent.click(within(openDialog()).getByRole('button', { name: t('adminUsers.removeTotp') }))
  await waitFor(() => expect(onChanged).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: t('adminUsers.endSessions') }))
  fireEvent.click(within(openDialog()).getByRole('button', { name: t('adminUsers.endSessions') }))
  expect((await screen.findByRole('alert')).textContent).toBeTruthy()
  cleanup()
})
