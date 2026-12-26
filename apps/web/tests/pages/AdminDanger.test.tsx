import { expect, mock, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/pages/AdminDanger')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('../../src/lib/api')),
  ...(await import('@testing-library/react')),
}))

test('with a word to type, it only goes ahead once it is typed, and with a copy first', async () => {
  const { DangerDialog, render, within, fireEvent, cleanup, waitFor } = load()
  const screen = within(document.body)
  const run = mock(async (_withoutBackup: boolean) => ({ ok: true }))
  const onDone = mock(() => {})
  const onClose = mock(() => {})
  render(
    <DangerDialog
      danger={{ title: 'Vaciar posts', body: <p>Se va todo</p>, word: 'posts', label: 'Vaciar', run }}
      backups
      onClose={onClose}
      onDone={onDone}
    />,
  )
  const go = screen.getByRole('button', { name: 'Vaciar' })
  expect(go.hasAttribute('disabled')).toBe(true)
  fireEvent.change(document.querySelector('.admin-confirm input') ?? document.body, { target: { value: 'posts' } })
  expect(go.hasAttribute('disabled')).toBe(false)
  fireEvent.click(go)
  await waitFor(() => expect(onDone).toHaveBeenCalled())
  expect(run).toHaveBeenCalledWith(false)
  expect(onClose).toHaveBeenCalled()
  cleanup()
})

test('unticking the copy warns, runs without it, and a refusal is shown', async () => {
  const { DangerDialog, ApiError, render, within, fireEvent, cleanup, t } = load()
  const screen = within(document.body)
  const run = mock(async (_withoutBackup: boolean) => {
    throw new ApiError('No se pudo', 500)
  })
  const onDone = mock(() => {})
  render(
    <DangerDialog danger={{ title: 'Purgar', body: <p>Lo viejo</p>, label: 'Purgar', run }} backups onClose={() => {}} onDone={onDone} />,
  )
  fireEvent.click(screen.getByRole('checkbox'))
  expect(screen.getByText(t('admin.db.withoutBackupWarning'))).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Purgar' }))
  expect((await screen.findByRole('alert')).textContent).toBe('No se pudo')
  expect(run).toHaveBeenCalledWith(true)
  expect(onDone).not.toHaveBeenCalled()
  cleanup()
})
