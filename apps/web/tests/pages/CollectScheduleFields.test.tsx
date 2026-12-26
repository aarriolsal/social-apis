import { expect, mock, test } from 'bun:test'
import type { Collector } from '../../src/lib/collect'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/pages/CollectScheduleFields')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))

test('options: the one chosen is marked, and another can be picked', () => {
  const { Options, render, within, fireEvent, cleanup } = load()
  const onPick = mock((_id: string) => {})
  const screen = within(document.body)
  render(
    <Options
      title="Red"
      items={[
        { id: 'x', label: 'X' },
        { id: 'threads', label: 'Threads' },
      ]}
      active="x"
      onPick={onPick}
    />,
  )
  expect(screen.getByRole('heading', { name: 'Red' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'X' }).className).toContain('active')
  fireEvent.click(screen.getByRole('button', { name: 'Threads' }))
  expect(onPick).toHaveBeenCalledWith('threads')
  cleanup()
})

const COLLECTOR = {
  network: 'x',
  kind: 'search',
  group: 'search',
  label: 'Búsqueda',
  params: [
    { name: 'q', label: 'Qué', placeholder: 'luna' },
    {
      name: 'tab',
      label: 'Pestaña',
      default: 'top',
      options: [
        { value: 'top', label: 'Destacados' },
        { value: 'live', label: 'Recientes' },
      ],
    },
  ],
} as unknown as Collector

test('what a collector asks for: a text and a choice, each told when it changes', () => {
  const { ParamFields, render, within, fireEvent, cleanup } = load()
  const onChange = mock((_name: string, _value: string) => {})
  const screen = within(document.body)
  render(<ParamFields collector={COLLECTOR} valueOf={(name) => (name === 'tab' ? 'top' : '')} onChange={onChange} />)
  fireEvent.change(screen.getByPlaceholderText('luna'), { target: { value: 'marte' } })
  expect(onChange).toHaveBeenLastCalledWith('q', 'marte')
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'live' } })
  expect(onChange).toHaveBeenLastCalledWith('tab', 'live')
  cleanup()
})

test('a collector that asks for nothing shows nothing', () => {
  const { ParamFields, render, cleanup } = load()
  const { container } = render(<ParamFields collector={{ ...COLLECTOR, params: [] }} valueOf={() => ''} onChange={() => {}} />)
  expect(container.innerHTML).toBe('')
  cleanup()
})

test('how often: the one chosen is selected', () => {
  const { IntervalPicker, render, within, fireEvent, cleanup } = load()
  const onChange = mock((_minutes: number) => {})
  const screen = within(document.body)
  render(<IntervalPicker value={180} onChange={onChange} />)
  expect(screen.getByRole('tab', { name: '3 h' }).getAttribute('aria-selected')).toBe('true')
  fireEvent.click(screen.getByRole('tab', { name: '1 h' }))
  expect(onChange).toHaveBeenCalledWith(60)
  cleanup()
})
