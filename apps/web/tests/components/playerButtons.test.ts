import { describe, expect, test } from 'bun:test'
import { withDom } from '../dom'

const load = withDom(async () => ({ ...(await import('../../src/components/playerButtons')), ...(await import('../../src/lib/i18n')) }))

const TRACKS = [
  { src: '/es.vtt', language: 'es', label: 'Español' },
  { src: '/en.vtt', language: 'en', label: 'English' },
]
const none = () => {}
const base = { muted: false, onSound: none, tracks: [], shown: null, onSubtitles: none, file: null, full: false, onFullscreen: none }

describe('the player’s buttons', () => {
  test('sound and full screen always; the rest only when there is something to do', () => {
    const { playerButtons } = load()
    expect(playerButtons(base).map((button) => button.id)).toEqual(['sound', 'fullscreen'])
    const all = playerButtons({ ...base, tracks: TRACKS, file: { href: '/f.mp4', name: 'f.mp4' }, onExpand: none })
    expect(all.map((button) => [button.id, button.important])).toEqual([
      ['sound', true],
      ['subtitles', false],
      ['download', false],
      ['expand', true],
      ['fullscreen', false],
    ])
    expect(all.find((button) => button.id === 'download')).toMatchObject({ href: '/f.mp4', download: 'f.mp4' })
  })

  test('each says what it would do now', () => {
    const { playerButtons, t } = load()
    expect(playerButtons({ ...base, muted: true })[0]).toMatchObject({ label: t('player.unmute'), icon: 'mute' })
    expect(playerButtons(base)[0]).toMatchObject({ label: t('player.mute'), icon: 'volume' })
    expect(playerButtons({ ...base, full: true }).at(-1)?.label).toBe(t('player.exitFullscreen'))
    const off = playerButtons({ ...base, tracks: TRACKS })[1]
    expect(off).toMatchObject({ label: t('player.subtitles'), pressed: false, className: 'player-cc' })
    expect(off.title).toBe(t('player.subtitlesList', { names: 'Español, English' }))
    const on = playerButtons({ ...base, tracks: TRACKS, shown: 0 })[1]
    expect(on).toMatchObject({ label: t('player.subtitlesOn', { name: 'Español' }), pressed: true, className: 'player-cc active' })
    expect(on.title).toBe(t('player.subtitlesNext', { name: 'Español' }))
    expect(playerButtons({ ...base, tracks: TRACKS.slice(0, 1), shown: 0 })[1].title).toBe(t('player.subtitlesOn', { name: 'Español' }))
  })
})
