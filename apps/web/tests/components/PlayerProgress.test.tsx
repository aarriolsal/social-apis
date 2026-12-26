import { describe, expect, mock, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/components/PlayerProgress')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))

describe('the position bar', () => {
  test('the time gone and the length, and moving it seeks', () => {
    const { PlayerProgress, render, within, fireEvent, cleanup, t } = load()
    const onSeek = mock((_to: number) => {})
    render(<PlayerProgress live={false} current={65} duration={200} buffered={100} onSeek={onSeek} />)
    const screen = within(document.body)
    expect(screen.getByText('1:05')).toBeTruthy()
    expect(screen.getByText('3:20')).toBeTruthy()
    const range = screen.getByRole('slider', { name: t('player.position') })
    expect(range.getAttribute('aria-valuetext')).toBe(t('player.positionText', { current: '1:05', duration: '3:20' }))
    expect(document.querySelector<HTMLElement>('.player-buffered')?.style.width).toBe('50%')
    fireEvent.change(range, { target: { value: '120' } })
    expect(onSeek).toHaveBeenCalledWith(120)
    cleanup()
  })

  test('a live stream: only «en directo», nothing to seek', () => {
    const { PlayerProgress, render, within, cleanup, t } = load()
    render(<PlayerProgress live current={10} duration={Infinity} buffered={0} onSeek={() => {}} />)
    const screen = within(document.body)
    expect(screen.getByText(t('player.live'))).toBeTruthy()
    expect(screen.queryByRole('slider')).toBeNull()
    cleanup()
  })
})
