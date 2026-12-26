import { expect, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/components/CopyButton')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))

test('copies its text and says so for a moment', async () => {
  const { CopyButton, render, within, fireEvent, waitFor, cleanup, t } = load()
  const copied: string[] = []
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: (text: string) => Promise.resolve(void copied.push(text)) },
  })
  render(<CopyButton text="curl '/api/x'" />)
  const screen = within(document.body)
  fireEvent.click(screen.getByRole('button', { name: t('explorer.copy') }))
  await waitFor(() => expect(screen.getByRole('button', { name: t('explorer.copied') })).toBeTruthy())
  expect(copied).toEqual(["curl '/api/x'"])
  cleanup()
})
