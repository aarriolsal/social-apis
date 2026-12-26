// The archive's copies settings (in app_settings): on or off, which networks, videos or not,
// and how much room. What's saved and what the administration sends, both checked.

import { entriesOf, isOneOf } from '@social-apis/core'
import { isBody } from '@social-apis/core/server'

export const MEDIA_SETTING = 'media_archive'

export type MediaSettings = {
  enabled: boolean
  // The networks whose media are copied; null: all of them (also ones added later).
  networks: string[] | null
  // The videos themselves too (their covers always): they take much more room.
  videos: boolean
  // Room for all the copies, and the most one file may take (MiB: 1024 × 1024 bytes).
  max_total_mb: number
  max_file_mb: number
}

export const MEDIA_DEFAULTS: MediaSettings = { enabled: false, networks: null, videos: false, max_total_mb: 5120, max_file_mb: 20 }
export const MEDIA_LIMITS = { max_total_mb: [100, 1_000_000], max_file_mb: [1, 500] } as const

// What was saved, checked field by field (what's wrong falls back to the default).
export const readMediaSettings = (saved: unknown, networks: string[]): MediaSettings => {
  const value = isBody(saved) ? saved : {}
  const settings = { ...MEDIA_DEFAULTS }
  if (typeof value.enabled === 'boolean') settings.enabled = value.enabled
  if (typeof value.videos === 'boolean') settings.videos = value.videos
  if (Array.isArray(value.networks))
    settings.networks = value.networks.filter((id): id is string => typeof id === 'string' && networks.includes(id))
  for (const [name, [min, max]] of entriesOf(MEDIA_LIMITS)) {
    const number = value[name]
    if (typeof number === 'number' && Number.isFinite(number)) settings[name] = Math.min(max, Math.max(min, Math.round(number)))
  }
  return settings
}

type ChangeKey = 'enabled' | 'videos' | 'networks' | 'max_total_mb' | 'max_file_mb'
const CHANGE_KEYS: readonly ChangeKey[] = ['enabled', 'videos', 'networks', 'max_total_mb', 'max_file_mb']
type Read<T> = { value: T } | string

const flag = (name: string, value: unknown): Read<boolean> => (typeof value === 'boolean' ? { value } : `${name}: true or false`)

const megabytes = (name: keyof typeof MEDIA_LIMITS, value: unknown): Read<number> => {
  const [min, max] = MEDIA_LIMITS[name]
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? { value } : `${name}: ${min}-${max}`
}

// How each setting the administration may change is read.
const READERS: { [K in ChangeKey]: (value: unknown, networks: string[]) => Read<MediaSettings[K]> } = {
  enabled: (value) => flag('enabled', value),
  videos: (value) => flag('videos', value),
  networks: (value, networks) => {
    if (value === null) return { value: null }
    if (Array.isArray(value) && value.every((id): id is string => typeof id === 'string' && networks.includes(id)))
      return { value: [...new Set(value)] }
    return `networks: null (all) or some of ${networks.join(', ')}`
  },
  max_total_mb: (value) => megabytes('max_total_mb', value),
  max_file_mb: (value) => megabytes('max_file_mb', value),
}

// Reads one into the change; what's wrong with it, if anything.
const readField = <K extends ChangeKey>(change: Partial<MediaSettings>, name: K, value: unknown, networks: string[]) => {
  const field = READERS[name](value, networks)
  if (typeof field === 'string') return field
  change[name] = field.value
  return null
}

// A change from the administration: only known fields, of the right kind and within limits.
export const parseMediaChange = (body: unknown, networks: string[]): Partial<MediaSettings> | string => {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'Give the settings to change'
  const change: Partial<MediaSettings> = {}
  for (const [name, value] of Object.entries(body)) {
    if (!isOneOf(CHANGE_KEYS, name)) return `Unknown setting: ${name}`
    const problem = readField(change, name, value, networks)
    if (problem) return problem
  }
  return change
}
