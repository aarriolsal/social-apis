import { describe, expect, test } from 'bun:test'
import { MEDIA_DEFAULTS, parseMediaChange, readMediaSettings } from '../src/mediaSettings'

const NETWORKS = ['x', 'tiktok']

describe('the copies’ settings', () => {
  test('settings: off by default; what was saved, checked and within limits', () => {
    expect(readMediaSettings(undefined, NETWORKS)).toEqual(MEDIA_DEFAULTS)
    expect(MEDIA_DEFAULTS.enabled).toBe(false)
    expect(
      readMediaSettings({ enabled: true, networks: ['x', 'gone'], max_total_mb: 1, max_file_mb: 10_000, videos: 'yes' }, NETWORKS),
    ).toEqual({ ...MEDIA_DEFAULTS, enabled: true, networks: ['x'], max_total_mb: 100, max_file_mb: 500 })
  })

  test('a change: only known fields, of their kind, within limits', () => {
    expect(parseMediaChange({ enabled: true, networks: ['x', 'x'], max_file_mb: 50 }, NETWORKS)).toEqual({
      enabled: true,
      networks: ['x'],
      max_file_mb: 50,
    })
    expect(parseMediaChange({ networks: null }, NETWORKS)).toEqual({ networks: null })
    expect(parseMediaChange({ networks: ['facebook'] }, NETWORKS)).toBeString()
    expect(parseMediaChange({ enabled: 'true' }, NETWORKS)).toBeString()
    expect(parseMediaChange({ max_total_mb: 10 }, NETWORKS)).toBeString()
    expect(parseMediaChange({ max_file_mb: 2.5 }, NETWORKS)).toBeString()
    expect(parseMediaChange({ path: '/etc' }, NETWORKS)).toBeString()
    expect(parseMediaChange([], NETWORKS)).toBeString()
  })
})
