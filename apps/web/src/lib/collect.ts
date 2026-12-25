// The collection page's API (/api/jobs) and its shapes.

import { enc } from './api'
import { t } from './i18n'
import { serverText } from './serverText'

export type TargetSource = 'follow' | 'seed' | 'discovered' | 'schedule'
export type TargetState = 'active' | 'pending' | 'rejected' | 'paused'

export type Target = {
  id: number
  network: string
  kind: string
  key: string
  source: TargetSource
  state: TargetState
  interval_minutes: number
  next_run: string
  last_run: string | null
  last_ok: string | null
  last_error: string | null
  fails: number
  cursor: { before?: number | null; pages?: number }
  note: string | null
  size: number | null
  name: string | null
  params: Record<string, string>
  last_posts?: number | null
}

export type JobSettings = {
  enabled: boolean
  workerSeen: string | null
  paused: boolean
  followMinutes: number
  indexMinutes: number
  // Items an index keeps at most, and the size one needs to enter it.
  indexMax: number
  indexMinSize: number
  paceMs: number
}

export type Jobs = {
  settings: JobSettings
  groups: { network: string; source: TargetSource; state: TargetState; targets: number; due: number; last_ok: string | null }[]
  errors: { network: string; kind: string; key: string; last_error: string; fails: number; last_run: string }[]
  days: { day: string; posts: number }[]
  today: { runs: number; failed: number; posts: number }
  // Posts first seen today of followed profiles, by network.
  followed_today: { network: string; posts: number }[]
  // Posts of followed profiles found deleted today.
  deleted_today: number
  next: Target[]
}

// An index a network grows on its own (its defineApi's `index`): items read regularly, with
// their history, so the Archive can search them. Its items open at /<network>/@<key>.
export type CollectIndex = {
  network: string
  title: string
  // What an item is called: one, many.
  item: [string, string]
  placeholder: string
  size_label: string
}

export type CollectParam = {
  name: string
  label: string
  options?: { value: string; label: string }[]
  default?: string
  placeholder?: string
}
export type Collector = {
  network: string
  kind: string
  group: 'trend' | 'search' | 'item'
  label: string
  params: CollectParam[]
  // Only with the network's account connected.
  account?: boolean
}

// A topic: the same query collected in several networks (a collection of kind `search` in each).
export const TOPIC_KIND = 'search'
export type Topic = {
  query: string
  interval_minutes: number
  targets: Target[]
  // Its posts published today, in the last 7 days and on a usual day of the 7 before today.
  found?: { today: number; week: number; usual: number }
}

// How today goes for a topic against a usual day: «+40 %», or null without a usual day.
export const topicChange = (found: Topic['found']) => {
  if (!found?.usual) return null
  const change = Math.round(((found.today - found.usual) / found.usual) * 100)
  return change > 0 ? `+${change} %` : `${change} %`
}
export type Topics = { topics: Topic[]; networks: { network: string; account: boolean }[] }

export type Run = {
  id: number
  target_id: number | null
  network: string
  kind: string
  key: string
  source: TargetSource
  name: string | null
  started_at: string
  duration_ms: number
  ok: boolean
  posts: number
  error: string | null
}

export type Runs = { total: number; kept_days: number; runs: Run[] }
export type SettingsAnswer = { settings: JobSettings; limits: Record<string, [number, number]>; min_pace_ms: number }

export const JOBS_PATH = '/api/jobs'

export const collectApi = {
  summary: () => JOBS_PATH,
  collectors: () => `${JOBS_PATH}/collectors`,
  targets: (source: 'follow' | 'schedule' | 'index', network?: string) =>
    `${JOBS_PATH}/targets?source=${source}${network ? `&network=${enc(network)}` : ''}`,
  indexes: () => `${JOBS_PATH}/indexes`,
  target: (id: number) => `${JOBS_PATH}/targets/${id}`,
  schedules: () => `${JOBS_PATH}/schedules`,
  runs: (filter: { network?: string | null; failed?: boolean }, offset = 0) => {
    const query = new URLSearchParams()
    if (filter.network) query.set('network', filter.network)
    if (filter.failed) query.set('failed', '1')
    if (offset) query.set('offset', String(offset))
    return `${JOBS_PATH}/runs${query.size ? `?${query}` : ''}`
  },
  settings: () => `${JOBS_PATH}/settings`,
  topics: () => `${JOBS_PATH}/topics`,
  topic: (query: string) => `${JOBS_PATH}/topics?q=${enc(query)}`,
  runTopic: (query: string) => `${JOBS_PATH}/topics/run?q=${enc(query)}`,
}

// Where a topic's page is.
export const topicPath = (query: string) => `/recoleccion/temas/${encodeURIComponent(query)}`

// A topic's state, from its networks': paused if all are, with errors if any has them.
export const topicTag = (topic: Topic) =>
  topic.targets.every((target) => target.state === 'paused')
    ? { label: t('collect.paused'), tone: 'warn' }
    : topic.targets.some((target) => target.last_error)
      ? { label: t('collect.withErrors'), tone: 'warn' }
      : { label: t('collect.activeTopic'), tone: 'ok' }

// How often a job can run, as offered.
export const INTERVALS = [
  { minutes: 60, label: '1 h' },
  { minutes: 120, label: '2 h' },
  { minutes: 180, label: '3 h' },
  { minutes: 360, label: '6 h' },
  { minutes: 720, label: '12 h' },
  { minutes: 1440, label: '24 h' },
]

export const formatInterval = (minutes: number) =>
  minutes % 1440 === 0 ? `${minutes / 1440} d` : minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`

export const formatDuration = (ms: number) =>
  ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`

export const SOURCE_LABEL: Record<TargetSource, string> = {
  follow: t('collect.source.follow'),
  seed: t('collect.source.seed'),
  discovered: t('collect.source.discovered'),
  schedule: t('collect.source.schedule'),
}

// A job's state as a tag: its text and the badge's look.
export const stateTag = (target: Pick<Target, 'state' | 'last_error'>) =>
  target.state === 'paused'
    ? { label: t('collect.paused'), tone: 'warn' }
    : target.state === 'rejected'
      ? { label: t('collect.rejected'), tone: 'outline' }
      : target.state === 'pending'
        ? { label: t('collect.pending'), tone: '' }
        : target.last_error
          ? { label: t('collect.withErrors'), tone: 'warn' }
          : { label: t('collect.active'), tone: 'ok' }

// A job's note, stored as a code by the worker (mentioned_by:<username>…). Older ones were
// stored as Spanish text: they read the same.
const LEGACY_NOTES: Record<string, string> = {
  'No existe': 'not_found',
  'La red ya no lo refresca': 'not_refreshed',
  'Añadido a mano': 'manual',
}
export const noteText = (note: string | null) => {
  if (!note) return null
  const code = LEGACY_NOTES[note] ?? note
  const mentioned = code.match(/^(?:mentioned_by:|Mencionado por @)(.+)$/)
  if (mentioned) return t('collect.note.mentioned_by', { username: mentioned[1] })
  if (code === 'not_found' || code === 'not_refreshed' || code === 'manual') return t(`collect.note.${code}`)
  return note
}

// What a kind of job is called (a collector's own label comes from /api/jobs/collectors).
const KIND_LABEL: Record<string, string> = {
  profile: t('collect.kind.profile'),
  tag: t('collect.kind.tag'),
  place: t('collect.kind.place'),
  community: t('collect.kind.community'),
  trending: t('collect.kind.trending'),
  explore: t('collect.kind.explore'),
  search: t('collect.kind.search'),
}

export const kindLabel = (kind: string, collectors: Collector[] = [], network?: string) => {
  const label = collectors.find((item) => item.kind === kind && (!network || item.network === network))?.label
  return label ? serverText(label) : (KIND_LABEL[kind] ?? kind)
}

// How a job is shown: its name, or its key with the kind's sign.
export const targetName = (target: Pick<Target, 'name' | 'kind' | 'key'>) =>
  target.name ?? (target.kind === 'profile' ? `@${target.key}` : target.kind === 'tag' ? `#${target.key}` : target.key)
