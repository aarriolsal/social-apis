import { describe, expect, test } from 'bun:test'
import type { Target } from '@social-apis/db'
import { cleanQuery, readTopic, sameQuery, TOPIC_KIND, topicKey, topicsOf } from '../src/jobTopics'

const target = (
  id: number,
  network: string,
  { kind, params, interval = 60 }: { kind: string; params: Record<string, string>; interval?: number },
): Target => ({
  id,
  network,
  kind,
  key: params.q ? topicKey(params.q) : `k${id}`,
  source: 'schedule',
  state: 'active',
  interval_minutes: interval,
  next_run: '2026-01-01T00:00:00.000Z',
  last_run: null,
  last_ok: null,
  last_error: null,
  fails: 0,
  cursor: {},
  note: null,
  size: null,
  name: null,
  params,
})

describe('topics', () => {
  test('a query, cleaned and compared without case', () => {
    expect(cleanQuery('  la   luna ')).toBe('la luna')
    expect(cleanQuery(3)).toBe('')
    expect(topicKey('luna')).toBe('q=luna')
    expect(sameQuery(target(1, 'x', { kind: TOPIC_KIND, params: { q: 'Luna' } }), 'luna')).toBe(true)
    expect(sameQuery(target(1, 'x', { kind: TOPIC_KIND, params: {} }), 'luna')).toBe(false)
  })

  test('one topic per query, with all its networks and the shortest interval, in order', () => {
    const topics = topicsOf([
      target(1, 'x', { kind: TOPIC_KIND, params: { q: 'Luna' }, interval: 120 }),
      target(2, 'threads', { kind: TOPIC_KIND, params: { q: 'luna' }, interval: 60 }),
      target(3, 'x', { kind: TOPIC_KIND, params: { q: 'Albacete' } }),
      target(4, 'x', { kind: 'trends', params: { q: 'nada' } }),
      target(5, 'x', { kind: TOPIC_KIND, params: {} }),
    ])
    expect(topics.map((topic) => [topic.query, topic.interval_minutes, topic.targets.map((item) => item.id)])).toEqual([
      ['Albacete', 60, [3]],
      ['Luna', 60, [1, 2]],
    ])
  })
})

describe('a topic as the web sends it', () => {
  const searchable = new Set(['x', 'threads'])
  test('a query, networks that can search it and an interval', () => {
    expect(readTopic({ query: ' la  luna ', networks: ['x', 'x', 'threads'], interval: 60 }, searchable)).toEqual({
      query: 'la luna',
      networks: ['x', 'threads'],
      interval: 60,
    })
  })
  test('anything else, said why', () => {
    expect(readTopic({ query: '', networks: ['x'], interval: 60 }, searchable)).toBe('Invalid query: 1-100 characters')
    expect(readTopic({ query: 'luna', networks: ['tiktok'], interval: 60 }, searchable)).toBe('Invalid networks')
    expect(readTopic({ query: 'luna', networks: [], interval: 60 }, searchable)).toBe('Invalid networks')
    expect(readTopic({ query: 'luna', networks: ['x'], interval: 5 }, searchable)).toContain('Invalid interval')
    expect(readTopic(null, searchable)).toBe('Invalid query: 1-100 characters')
  })
})
