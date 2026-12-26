import { describe, expect, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/pages/ExplorerResponse')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))

const answer = { url: '/api/x/users/NASA', status: 200, ms: 120, bytes: 2048, type: 'application/json', text: '{"ok":true}' }

describe('what came back', () => {
  test('before sending: how to; then the status, time, size and a link to it', () => {
    const { ExplorerResponse, render, within, cleanup, t } = load()
    const { rerender } = render(<ExplorerResponse result={null} url="/api/x" />)
    const screen = within(document.body)
    expect(screen.getByText(t('explorer.send'))).toBeTruthy()
    rerender(<ExplorerResponse result={answer} url="/api/x" />)
    expect(document.querySelector('.status.ok')?.textContent).toContain('200')
    expect(screen.getByText(/120 ms · 2.0 KB/)).toBeTruthy()
    expect(screen.getByRole('link', { name: new RegExp(t('explorer.open')) }).getAttribute('href')).toBe(answer.url)
    cleanup()
  })

  test('an error in its colour; an answer that is not JSON, said', () => {
    const { ExplorerResponse, render, within, cleanup, t } = load()
    render(<ExplorerResponse result={{ ...answer, status: 404, text: null, type: 'image/png' }} url="/api/x" />)
    expect(document.querySelector('.status.error')?.textContent).toContain('404')
    expect(within(document.body).getByText(t('explorer.notJson', { type: 'image/png' }))).toBeTruthy()
    cleanup()
  })

  test('the code to ask for it, in each language', () => {
    const { ExplorerResponse, render, within, fireEvent, cleanup } = load()
    render(<ExplorerResponse result={answer} url="/api/x" />)
    const screen = within(document.body)
    fireEvent.click(screen.getByRole('tab', { name: 'curl' }))
    expect(document.querySelector('pre.snippet')?.textContent).toBe("curl '/api/x'")
    fireEvent.click(screen.getByRole('tab', { name: 'Python' }))
    expect(document.querySelector('pre.snippet')?.textContent).toContain('requests')
    cleanup()
  })
})
