import { expect, test } from 'bun:test'
import type { Network } from '../../src/networks'
import type { ProfileView } from '../../src/networks/types'
import { withDom } from '../dom'
import { answerPaths } from './answers'

const load = withDom(async () => ({
  ...(await import('../../src/pages/ProfileHeader')),
  ...(await import('../../src/lib/i18n')),
  ...(await import('@testing-library/react')),
  ...(await import('react-router')),
}))
const answer = answerPaths()

const network = (type: 'text' | 'media') =>
  ({
    id: 'x',
    name: 'X',
    type,
    path: '/x',
    color: 'var(--accent)',
    profile: {},
    textLinks: { mention: (handle: string) => `/x/@${handle}`, hashtag: (tag: string) => `/x/search?q=%23${tag}` },
  }) as unknown as Network

const VIEW: ProfileView = {
  username: 'nasa',
  name: 'NASA',
  avatar: null,
  verified: true,
  notes: ['Gobierno'],
  bio: 'Exploring the universe',
  facts: [{ text: 'nasa.gov', href: 'https://nasa.gov' }, { text: 'Desde 2007' }],
  stats: [
    { label: 'seguidores', value: 89_000_000 },
    { label: 'siguiendo', value: null },
  ],
  chips: [{ to: '/x/search?q=luna', label: 'Luna' }],
  url: 'https://x.com/nasa',
}
const ITEM = { network: 'x', kind: 'profile', key: 'nasa', label: '@nasa', path: '/x/@nasa' }

test('who it is, what it says, its counts (those it gives), facts, topics and where to see it', () => {
  const { ProfileHeader, MemoryRouter, render, within, cleanup, t } = load()
  answer({ '/api/library': { favorites: [], history: [] } })
  const screen = within(document.body)
  render(
    <MemoryRouter>
      <ProfileHeader network={network('text')} view={VIEW} data={null} item={ITEM} />
    </MemoryRouter>,
  )
  expect(screen.getByRole('heading', { name: 'NASA' })).toBeTruthy()
  expect(screen.getByText(/@nasa/)).toBeTruthy()
  expect(screen.getByText(/Gobierno/)).toBeTruthy()
  expect(screen.getByText('Exploring the universe')).toBeTruthy()
  expect(screen.getByText(/seguidores/)).toBeTruthy()
  expect(screen.queryByText(/siguiendo/)).toBeNull()
  expect(screen.getByRole('link', { name: /nasa\.gov/ }).getAttribute('href')).toBe('https://nasa.gov')
  expect(screen.getByText('Desde 2007')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Luna' }).getAttribute('href')).toBe('/x/search?q=luna')
  expect(screen.getByRole('link', { name: t('postPage.viewOn', { network: 'X' }) }).getAttribute('href')).toBe('https://x.com/nasa')
  expect(screen.getByRole('button', { name: new RegExp(t('follow.follow')) })).toBeTruthy()
  cleanup()
})

test('a media network shows the picture beside; one that can’t be followed has no button', () => {
  const { ProfileHeader, MemoryRouter, render, within, cleanup, t } = load()
  answer({ '/api/library': { favorites: [], history: [] } })
  const screen = within(document.body)
  const { container } = render(
    <MemoryRouter>
      <ProfileHeader network={network('media')} view={{ ...VIEW, followable: false, chips: [], facts: [] }} data={null} item={ITEM} />
    </MemoryRouter>,
  )
  expect(container.querySelector('.profile-header.with-photo')).toBeTruthy()
  expect(screen.queryByRole('button', { name: new RegExp(t('follow.follow')) })).toBeNull()
  expect(container.querySelector('.chips')).toBeNull()
  cleanup()
})
