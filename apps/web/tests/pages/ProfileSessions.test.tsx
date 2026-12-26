import { expect, test } from 'bun:test'
import { withDom } from '../dom'
import { answerPaths } from './answers'

const load = withDom(async () => ({
  ...(await import('../../src/pages/ProfileSessions')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('../../src/lib/api')),
  ...(await import('@testing-library/react')),
}))
const answer = answerPaths()

const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/140.0'
const session = (id: string, current: boolean) => ({
  id,
  current,
  agent: AGENT,
  amr: ['pwd', 'otp'],
  created_at: '2026-01-01T10:00:00Z',
  last_used_at: '2026-01-02T10:00:00Z',
})

test('the sessions: this one marked, another one can be ended, and every other at once', async () => {
  const { Sessions, render, within, fireEvent, cleanup, waitFor, t, invalidate } = load()
  invalidate('/api/auth/sessions')
  const spy = answer({
    '/api/auth/sessions': { sessions: [session('a', true), session('b', false)] },
    '/api/auth/sessions/b': { ok: true },
  })
  const screen = within(document.body)
  render(<Sessions />)
  expect(await screen.findByText(t('security.thisOne'))).toBeTruthy()
  // Only the other one has its button to end it.
  const end = screen.getAllByRole('button', { name: t('security.end') })
  expect(end.length).toBe(1)
  fireEvent.click(end[0])
  await waitFor(() => expect(spy.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true))
  expect(await screen.findByRole('button', { name: t('security.endOthers') })).toBeTruthy()
  cleanup()
})

test('no extension paired: says so; pairing shows the code to type in it', async () => {
  const { Extensions, render, within, fireEvent, cleanup, t, invalidate } = load()
  invalidate('/api/auth/extensions')
  answer({ '/api/auth/extensions': { extensions: [] }, '/api/auth/pair': { code: 'ABCD-1234', expires_at: '2026-01-01T10:10:00Z' } })
  const screen = within(document.body)
  render(<Extensions />)
  expect(await screen.findByText(t('security.noExtensions'))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: t('security.pairButton') }))
  expect(await screen.findByText('ABCD-1234')).toBeTruthy()
  cleanup()
})

test('a paired extension can be revoked', async () => {
  const { Extensions, render, within, fireEvent, cleanup, waitFor, t, invalidate } = load()
  invalidate('/api/auth/extensions')
  const spy = answer({
    '/api/auth/extensions': {
      extensions: [{ id: 'e1', agent: AGENT, created_at: '2026-01-01T10:00:00Z', last_used_at: '2026-01-02T10:00:00Z' }],
    },
    '/api/auth/extensions/e1': { ok: true },
  })
  const screen = within(document.body)
  render(<Extensions />)
  fireEvent.click(await screen.findByRole('button', { name: t('security.revoke') }))
  await waitFor(() => expect(spy.mock.calls.some(([input, init]) => init?.method === 'DELETE' && String(input).endsWith('/e1'))).toBe(true))
  cleanup()
})
