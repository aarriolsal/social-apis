// The collection page's topics, made of the collections of kind `search`.

import type { Target } from '@social-apis/db'

// A topic: the same query collected in several networks, each with its `search` collector.
// They are collections (source 'schedule', kind 'search'), one per network, keyed by the query.
export const TOPIC_KIND = 'search'
export const topicKey = (query: string) => `q=${query}`
export const cleanQuery = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '')
export const sameQuery = (target: Target, query: string) => (target.params.q ?? '').toLowerCase() === query.toLowerCase()

export type Topic = {
  query: string
  interval_minutes: number
  targets: Target[]
  // Its posts published today, in the last 7 days and on a usual day of the 7 before today.
  found?: { today: number; week: number; usual: number }
}

// The topics, from the collections of kind `search`, by query (as first written).
export const topicsOf = (targets: Target[]): Topic[] => {
  const topics = new Map<string, Topic>()
  for (const target of targets) {
    if (target.kind !== TOPIC_KIND || !target.params.q) continue
    const id = target.params.q.toLowerCase()
    const topic = topics.get(id) ?? { query: target.params.q, interval_minutes: target.interval_minutes, targets: [] }
    topic.targets.push(target)
    topic.interval_minutes = Math.min(topic.interval_minutes, target.interval_minutes)
    topics.set(id, topic)
  }
  return [...topics.values()].sort((a, b) => a.query.localeCompare(b.query, 'es'))
}
