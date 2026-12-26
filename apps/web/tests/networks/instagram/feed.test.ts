import { describe, expect, test } from 'bun:test'
import type { InstagramMediaSummary, InstagramProfile } from '@social-apis/instagram/apiTypes'
import { withDom } from '../../dom'

const load = withDom(() => import('../../../src/networks/instagram/feed'))

const profile = { username: 'nasa', full_name: 'NASA', profile_pic_url: 'https://img/nasa.jpg', is_verified: true } as InstagramProfile
const post = (extra: Partial<InstagramMediaSummary> = {}) =>
  ({
    id: '3000000000000000000',
    code: 'ABC',
    media: [],
    caption: 'Hola',
    likes: 3,
    comments: 1,
    kind: 'carousel',
    ...extra,
  }) as InstagramMediaSummary

describe('an Instagram post in a timeline', () => {
  test('the followed profile fills in what its own posts leave out', () => {
    const { instagramEntry } = load()
    expect(instagramEntry(post(), profile).author).toEqual({ name: 'NASA', handle: 'nasa', avatar: 'https://img/nasa.jpg', verified: true })
    expect(instagramEntry(post()).author).toEqual({ name: 'Instagram', handle: null, avatar: null, verified: false })
  })

  test('a collab’s author is someone else: their name and picture, not the profile’s', () => {
    const { instagramEntry } = load()
    const other = { username: 'esa', full_name: '', profile_pic_url: null, is_verified: false }
    expect(instagramEntry(post({ author: other } as Partial<InstagramMediaSummary>), profile).author).toEqual({
      name: 'esa',
      handle: 'esa',
      avatar: null,
      verified: false,
    })
  })

  test('its format, and whether its counts must be asked for', () => {
    const { instagramEntry } = load()
    expect(instagramEntry(post()).format).toBe('carousel')
    expect(instagramEntry(post({ kind: 'video' })).format).toBe('video')
    expect(instagramEntry(post({ kind: 'image' })).format).toBeNull()
    // No media yet (a grid's cover only): the post itself says the rest.
    expect(instagramEntry(post()).loadDetail).toBeFunction()
    expect(instagramEntry(post({ media: [{ type: 'image', url: 'u' }] } as Partial<InstagramMediaSummary>)).loadDetail).toBeUndefined()
  })
})
