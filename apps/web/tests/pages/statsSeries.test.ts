import { expect, test } from 'bun:test'
import { withDom } from '../dom'
import { registerTestNetworks } from './networks'

const load = withDom(async () => {
  await registerTestNetworks()
  return import('../../src/pages/statsSeries')
})

test('a network keeps its colour by its place, and an unknown one takes the first', () => {
  const { networkColor } = load()
  expect(networkColor('threads')).not.toBe(networkColor('x'))
  expect(networkColor('myspace')).toBe(networkColor('x'))
})

test('a network by its name, or by its id when it is no longer registered', () => {
  const { networkName } = load()
  expect(networkName('x')).toBe('X')
  expect(networkName('myspace')).toBe('myspace')
})

test('every day of the period gets a row, with zeros where nothing was', () => {
  const { byDay } = load()
  const rows = byDay(['2026-01-01', '2026-01-02'], [{ day: '2026-01-02', key: 'x', value: 3 }], ['x', 'threads'])
  expect(rows).toEqual([
    { day: '2026-01-01', x: 0, threads: 0 },
    { day: '2026-01-02', x: 3, threads: 0 },
  ])
})
