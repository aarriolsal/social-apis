import { expect, mock, test } from 'bun:test'
import { withDom } from '../dom'
import { answerPaths } from './answers'
import { registerTestNetworks } from './networks'

const load = withDom(async () => {
  await registerTestNetworks()
  return { ...(await import('../../src/pages/ArchiveFilters')), ...(await import('@testing-library/react')) }
})
const answer = answerPaths()

const STATS = {
  posts: 30,
  profiles: 2,
  hashtags: 3,
  oldest: null,
  networks: [
    { network: 'x', posts: 20 },
    { network: 'threads', posts: 10 },
  ],
}
const TAGS = {
  hashtags: [
    { tag: 'moon', posts: 5 },
    { tag: 'mars', posts: 1 },
  ],
}

test('the filters in use show as pills; each one removes its own', () => {
  const { ActiveFilters, render, within, fireEvent, cleanup } = load()
  const screen = within(document.body)
  const update = mock((_changes: Record<string, string | null>) => {})
  render(<ActiveFilters params={new URLSearchParams('author=nasa&media=1&hashtag=moon,mars')} update={update} />)
  fireEvent.click(screen.getByText('@nasa'))
  expect(update).toHaveBeenLastCalledWith({ author: null })
  fireEvent.click(screen.getByText('#moon'))
  expect(update).toHaveBeenLastCalledWith({ hashtag: 'mars', hashtag_mode: null })
  cleanup()
})

test('with no filter in use there are no pills', () => {
  const { ActiveFilters, render, cleanup } = load()
  const { container } = render(<ActiveFilters params={new URLSearchParams('q=nasa')} update={() => {}} />)
  expect(container.innerHTML).toBe('')
  cleanup()
})

test('the dialog: networks by what they kept, the hashtags, and clearing everything', async () => {
  const { FilterDialog, render, within, fireEvent, cleanup } = load()
  answer({ '/api/content/stats': STATS, '/api/content/hashtags': TAGS })
  const screen = within(document.body)
  const update = mock((_changes: Record<string, string | null>) => {})
  render(<FilterDialog open onClose={() => {}} params={new URLSearchParams('hashtag=moon')} update={update} />)
  await screen.findByTitle('Threads')
  const networks = [...document.querySelectorAll('.filter-option img')].map((mark) => mark.getAttribute('title'))
  expect(networks).toEqual(['X', 'Threads'])
  fireEvent.click(await screen.findByText('#mars'))
  expect(update).toHaveBeenLastCalledWith({ hashtag: 'moon,mars' })
  fireEvent.click(screen.getByRole('button', { pressed: true, name: /#moon/ }))
  expect(update).toHaveBeenLastCalledWith({ hashtag: null, hashtag_mode: null })
  const cleared = update.mock.calls.length
  fireEvent.click(screen.getAllByRole('button').find((button) => button.className === 'secondary-button') ?? document.body)
  expect(update.mock.calls.length).toBe(cleared + 1)
  expect(Object.values(update.mock.calls[cleared][0]).every((value) => value === null)).toBe(true)
  cleanup()
})
