import { describe, expect, test } from 'bun:test'
import { MemoryRouter } from 'react-router'
import type { FeedEntry } from '../../src/lib/feed'
import type { Network } from '../../src/networks'
import { withDom } from '../dom'

const load = withDom(async () => ({
  ...(await import('../../src/pages/PostFacts')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
}))

const network = { textLinks: { mention: (handle: string) => `/x/@${handle}` } } as unknown as Network
const person = (handle: string | null, name: string) => ({ handle, name, avatar: null, verified: false }) as FeedEntry['author']

describe('a post’s facts and counts', () => {
  test('where, its sound, its topics, who is in it (with a link when they have a profile) and its files', () => {
    const { PostFacts, render, within, cleanup } = load()
    render(
      <MemoryRouter>
        <PostFacts
          network={network}
          details={{
            place: { label: 'Albacete', to: '/x/places/1' },
            audio: { title: 'Canción', artist: 'Alguien' },
            facts: ['0:30'],
            chips: [{ label: '#luna', to: '/x/tags/luna' }],
            people: [
              { label: 'Con', people: [person('ana', 'Ana'), person(null, 'Sin perfil')] },
              { label: 'Nadie', people: [] },
            ],
            files: [{ label: 'es.vtt', href: '/es.vtt' }],
          }}
        />
      </MemoryRouter>,
    )
    const screen = within(document.body)
    expect(screen.getByRole('link', { name: 'Albacete' }).getAttribute('href')).toBe('/x/places/1')
    expect(screen.getByText(/Canción/)).toBeTruthy()
    expect(screen.getByText('0:30')).toBeTruthy()
    expect(screen.getByRole('link', { name: '#luna' }).getAttribute('href')).toBe('/x/tags/luna')
    expect(screen.getByRole('link', { name: /ana/ }).getAttribute('href')).toBe('/x/@ana')
    expect(screen.getByText('Sin perfil').closest('a')).toBeNull()
    expect(screen.queryByText('Nadie')).toBeNull()
    expect(screen.getByRole('link', { name: 'es.vtt' }).getAttribute('href')).toBe('/es.vtt')
    cleanup()
  })

  test('its counts: likes (or reactions), replies, the network’s own and views', () => {
    const { PostMetrics, render, cleanup, t } = load()
    const entry = {
      likes: 1200,
      replies: 3,
      views: 5000,
      extra: [
        { icon: 'repost', label: 'reposts', value: 7 },
        { icon: 'quote', label: 'citas', value: 0 },
      ],
    }
    render(<PostMetrics entry={entry as unknown as FeedEntry} />)
    const titles = [...document.querySelectorAll('.post-metrics [title]')].map((item) => item.getAttribute('title'))
    expect(titles).toHaveLength(3)
    expect(titles[0]).toContain(t('counts.likes'))
    expect(titles[1]).toContain(t('counts.comments'))
    expect(titles[2]).toContain('reposts')
    expect(document.querySelector('.post-metrics .muted')?.textContent).toBeTruthy()
    cleanup()
  })
})
