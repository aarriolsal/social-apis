// What a network's answer contains, in a shape common to every network, so it can be kept
// (packages/db stores it). Each endpoint says it with `store` (see defineApi).

import { log as rootLog } from '@social-apis/runtime'

const log = rootLog.child({ component: 'records' })

export type ProfileRecord = {
  network: string
  // The @name, as the network writes it.
  username: string
  externalId?: string | null
  name?: string | null
  bio?: string | null
  avatarUrl?: string | null
  url?: string | null
  verified?: boolean | null
  followers?: number | null
  following?: number | null
  postsCount?: number | null
}

export type MediaRecord = { type: string; url: string | null; thumbnailUrl?: string | null; width?: number | null; height?: number | null }

// A media item's size, if the network gives it (so the archive can show it in its shape).
export const sizeOf = (item: object): Pick<MediaRecord, 'width' | 'height'> => {
  const { width, height } = item as { width?: unknown; height?: unknown }
  return typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0 ? { width, height } : {}
}

export type PostRecord = {
  network: string
  // The network's id for it (unique within the network).
  externalId: string
  author?: { username: string; name?: string | null; avatarUrl?: string | null; verified?: boolean | null } | null
  text: string
  createdAt?: string | null
  url?: string | null
  // Where it opens in this app.
  path: string
  media?: MediaRecord[]
  likes?: number | null
  replies?: number | null
  reposts?: number | null
  views?: number | null
  // Hashtags the network gives apart from the text (a tag page, a video's tags); those in
  // the text are found anyway.
  hashtags?: string[]
  // @names it refers to apart from the text (e.g. where it was forwarded from).
  mentions?: string[]
  // Addresses it links to that aren't in the text (behind a word, in a link card…).
  links?: string[]
}

// What the posts belong to when it isn't their author: a tag page, a place, a community…
// (the same kind and key as what users follow), so «Para ti» can find them.
export type ContentSource = { kind: string; key: string }

export type ContentRecords = { profiles?: ProfileRecord[]; posts?: PostRecord[]; source?: ContentSource }

// Who keeps what passes through the APIs (set by the process that has a database).
type Recorder = (records: ContentRecords) => Promise<void>

let recorder: Recorder | null = null

export const setRecorder = (next: Recorder | null) => {
  recorder = next
}

// Hands records to the recorder, if there is one, without delaying the answer; a failure
// is only logged (keeping is a bonus, answering is the job).
export const record = (make: () => ContentRecords) => {
  if (!recorder) return
  const current = recorder
  queueMicrotask(() => {
    try {
      const records = make()
      if (!records.profiles?.length && !records.posts?.length) return
      current(records).catch((error: unknown) => log.error('Could not keep content', { error }))
    } catch (error) {
      log.error('Could not read content to keep', { error })
    }
  })
}
