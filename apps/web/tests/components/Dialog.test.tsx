import { expect, mock, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({ ...(await import('../../src/components/Dialog')), ...(await import('@testing-library/react')) }))

test('closed, nothing of it shows; open, its title, body and footer, as a modal', () => {
  const { Dialog, render, within, cleanup } = load()
  const screen = within(document.body)
  const { rerender } = render(
    <Dialog open={false} onClose={() => {}} title="Borrar copia" footer={<button type="button">Sí</button>}>
      ¿Seguro?
    </Dialog>,
  )
  expect(screen.queryByText('Borrar copia')).toBeNull()
  rerender(
    <Dialog open onClose={() => {}} title="Borrar copia" footer={<button type="button">Sí</button>}>
      ¿Seguro?
    </Dialog>,
  )
  expect(screen.getByRole('heading', { name: 'Borrar copia' })).toBeTruthy()
  expect(screen.getByText('¿Seguro?')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Sí' })).toBeTruthy()
  expect(document.querySelector('dialog')?.open).toBe(true)
  cleanup()
})

test('the close button, Escape and a press on the backdrop close it', () => {
  const { Dialog, render, within, fireEvent, cleanup } = load()
  const screen = within(document.body)
  const onClose = mock(() => {})
  render(
    <Dialog open onClose={onClose} title="Ajustes">
      <p>Contenido</p>
    </Dialog>,
  )
  fireEvent.click(screen.getByRole('button', { name: /cerrar|close/i }))
  const dialog = document.querySelector('dialog')
  if (!dialog) throw new Error('no dialog')
  fireEvent(dialog, new Event('cancel', { cancelable: true }))
  fireEvent.click(dialog)
  // A press inside it is not on the backdrop.
  fireEvent.click(screen.getByText('Contenido'))
  expect(onClose).toHaveBeenCalledTimes(3)
  cleanup()
})

test('a confirmation: confirming does it and closes; cancelling only closes', () => {
  const { ConfirmDialog, render, within, fireEvent, cleanup } = load()
  const screen = within(document.body)
  const onConfirm = mock(() => {})
  const onCancel = mock(() => {})
  render(
    <ConfirmDialog open title="¿Vaciar la tabla?" confirmLabel="Vaciar" danger onConfirm={onConfirm} onCancel={onCancel}>
      No se puede deshacer.
    </ConfirmDialog>,
  )
  const confirm = screen.getByRole('button', { name: 'Vaciar' })
  expect(confirm.className).toContain('danger')
  fireEvent.click(screen.getByRole('button', { name: /cancelar|cancel/i }))
  expect(onConfirm).toHaveBeenCalledTimes(0)
  expect(onCancel).toHaveBeenCalledTimes(1)
  fireEvent.click(confirm)
  expect(onConfirm).toHaveBeenCalledTimes(1)
  expect(onCancel).toHaveBeenCalledTimes(2)
  cleanup()
})
