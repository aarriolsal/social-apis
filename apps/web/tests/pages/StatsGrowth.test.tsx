import { expect, test } from 'bun:test'
import type { Stats } from '@social-apis/db/apiTypes'
import { MemoryRouter } from 'react-router'
import { withDom } from '../dom'
import { registerTestNetworks } from './networks'

const load = withDom(async () => {
  await registerTestNetworks()
  return { ...(await import('../../src/pages/StatsGrowth')), ...(await import('@testing-library/react')) }
})

const stats = (part: Partial<Stats>) => ({ followers: [], growing: [], ...part }) as Stats

test('nothing followed and nothing growing: no charts', () => {
  const { Followers, Growing, render, cleanup } = load()
  const { container } = render(
    <MemoryRouter>
      <Followers stats={stats({})} />
      <Growing stats={stats({})} />
    </MemoryRouter>,
  )
  expect(container.innerHTML).toBe('')
  cleanup()
})

test('each followed profile: its link, its last figure and how much it changed', () => {
  const { Followers, render, within, cleanup } = load()
  const screen = within(document.body)
  render(
    <MemoryRouter>
      <Followers
        stats={stats({
          followers: [
            {
              network: 'x',
              username: 'nasa',
              name: 'NASA',
              avatar_url: null,
              points: [
                { day: '2026-01-01', followers: 100 },
                { day: '2026-01-02', followers: 150 },
              ],
            },
            { network: 'threads', username: 'esa', name: null, avatar_url: null, points: [] },
          ],
        })}
      />
    </MemoryRouter>,
  )
  expect(screen.getByRole('link', { name: /NASA/ }).getAttribute('href')).toBe('/x/@nasa')
  expect(screen.getByText('+50')).toBeTruthy()
  expect(document.querySelector('.delta.up')).toBeTruthy()
  expect(screen.getAllByText(/esa/).length).toBeGreaterThan(0)
  cleanup()
})

test('the posts that grow: who wrote them, a link to each and their network mark', () => {
  const { Growing, render, within, cleanup } = load()
  const screen = within(document.body)
  render(
    <MemoryRouter>
      <Growing
        stats={stats({ growing: [{ network: 'x', id: '1', path: '/x/status/1', author: 'nasa', text: 'Moon', gained: 10, views: 99 }] })}
      />
    </MemoryRouter>,
  )
  const link = screen.getByRole('link', { name: /@nasa/ })
  expect(link.getAttribute('href')).toBe('/x/status/1')
  expect(link.querySelector('img')?.getAttribute('title')).toBe('X')
  cleanup()
})
