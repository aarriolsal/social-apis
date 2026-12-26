import { expect, mock, test } from 'bun:test'
import { withDom } from '../dom'
import { answerPaths } from './answers'

const load = withDom(async () => ({
  ...(await import('../../src/pages/ProfileSecurityDialogs')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))
const answer = answerPaths()

const type = (input: Element | null | undefined, value: string, fireEvent: { change: (element: Element, init: object) => void }) => {
  if (!input) throw new Error('no such field')
  fireEvent.change(input, { target: { value } })
}

test('changing the password: two that differ say so, without asking the server', () => {
  const { ChangePassword, render, within, fireEvent, cleanup, t } = load()
  const spy = answer({})
  const screen = within(document.body)
  render(<ChangePassword open onClose={() => {}} />)
  const [current, next, repeat] = document.querySelectorAll('input[type=password]')
  type(current, 'old password 1', fireEvent)
  type(next, 'a new long password', fireEvent)
  type(repeat, 'another long password', fireEvent)
  fireEvent.submit(document.querySelector('form') ?? document.body)
  expect(screen.getByRole('alert').textContent).toBe(t('auth.errors.mismatch'))
  expect(spy).not.toHaveBeenCalled()
  cleanup()
})

test('changing the password: once the server takes it, it says it changed', async () => {
  const { ChangePassword, render, within, fireEvent, cleanup, t } = load()
  answer({ '/api/auth/password': { ok: true } })
  const screen = within(document.body)
  render(<ChangePassword open onClose={() => {}} />)
  const [current, next, repeat] = document.querySelectorAll('input[type=password]')
  type(current, 'old password 1', fireEvent)
  type(next, 'a new long password', fireEvent)
  type(repeat, 'a new long password', fireEvent)
  fireEvent.submit(document.querySelector('form') ?? document.body)
  expect(await screen.findByText(t('auth.passwordChanged'))).toBeTruthy()
  cleanup()
})

test('turning the second factor off: a wrong code says why and it stays on', async () => {
  const { DisableTotp, render, within, fireEvent, cleanup } = load()
  answer({ '/api/auth/totp/disable': () => Response.json({ error: 'invalid_code' }, { status: 401 }) })
  const screen = within(document.body)
  const onDone = mock(() => {})
  render(<DisableTotp open onClose={() => {}} onDone={onDone} />)
  type(document.querySelector('input[type=password]'), 'my password', fireEvent)
  type(document.querySelector('input[inputmode=numeric]'), '000 000', fireEvent)
  fireEvent.submit(document.querySelector('form') ?? document.body)
  expect((await screen.findByRole('alert')).textContent).toBeTruthy()
  expect(onDone).not.toHaveBeenCalled()
  cleanup()
})

test('turning the second factor off: done, the dialog closes and the page hears it', async () => {
  const { DisableTotp, render, fireEvent, cleanup, waitFor } = load()
  const spy = answer({ '/api/auth/totp/disable': { ok: true } })
  const onDone = mock(() => {})
  const onClose = mock(() => {})
  render(<DisableTotp open onClose={onClose} onDone={onDone} />)
  type(document.querySelector('input[type=password]'), 'my password', fireEvent)
  type(document.querySelector('input[inputmode=numeric]'), '123 456', fireEvent)
  fireEvent.submit(document.querySelector('form') ?? document.body)
  await waitFor(() => expect(onDone).toHaveBeenCalled())
  expect(onClose).toHaveBeenCalled()
  // The code goes without its spaces.
  const [, init] = spy.mock.calls[0] ?? []
  expect(JSON.parse(String(init?.body))).toEqual({ password: 'my password', code: '123456' })
  cleanup()
})
