// Live: Spaces (audio rooms) and broadcasts, as their pages show them.

import type { XBroadcast, XLiveStream, XSpaceData, XUserResult } from './types'
import { mapUserRef, ms, toNumber } from './map'
import { X_BASE_URL } from './consts'

// Logged out, X gives only the id and photo of who is in a Space (the host has a name).
const spaceUser = (user: {
  avatar_url?: string
  display_name?: string
  twitter_screen_name?: string
  is_verified?: boolean
  user_results?: { rest_id?: string; result?: XUserResult | null }
}) => {
  const ref = mapUserRef(user.user_results?.result)
  return {
    id: user.user_results?.rest_id ?? ref?.id ?? null,
    username: user.twitter_screen_name ?? ref?.username ?? null,
    name: user.display_name ?? ref?.name ?? null,
    avatar_url: user.avatar_url ?? ref?.avatar_url ?? null,
    is_verified: user.is_verified ?? ref?.is_verified ?? false,
  }
}

// A Space: live audio rooms. X gives who is in it, not the audio, to logged-out visitors.
export const mapSpace = (data: XSpaceData) => {
  const space = data.audio_space_by_rest_id
  const meta = space?.metadata
  // fetchSpace only lets through Spaces with their details: this is X changing its answer.
  if (!space || !meta) throw new Error('The Space came without its details')
  const participants = meta.participants ?? {}
  return {
    id: space.rest_id ?? null,
    url: `${X_BASE_URL}/i/spaces/${space.rest_id}`,
    title: meta.title ?? null,
    // Running, Ended, NotStarted…
    state: meta.state ?? null,
    host: mapUserRef(meta.creator_results?.result),
    started_at: ms(meta.start),
    scheduled_at: ms(meta.scheduled_start),
    ended_at: ms(meta.ended_at),
    live_listeners: meta.total_live_listeners ?? null,
    replay_listens: meta.total_replay_watched ?? null,
    has_replay: meta.is_space_available_for_replay ?? false,
    admins: (participants.admins ?? []).map(spaceUser),
    speakers: (participants.speakers ?? []).map(spaceUser),
    listeners: participants.total ?? null,
  }
}

// A live video: its details and an HLS playlist to watch it live or recorded.
export const mapBroadcast = ({ broadcast, stream }: { broadcast: XBroadcast; stream: XLiveStream | null }) => ({
  id: broadcast.id,
  url: `${X_BASE_URL}/i/broadcasts/${broadcast.id}`,
  title: broadcast.status || null,
  // RUNNING (live), ENDED, NOT_STARTED…
  state: broadcast.state ?? null,
  is_live: broadcast.state === 'RUNNING',
  host: broadcast.username
    ? {
        id: broadcast.twitter_user_id ?? null,
        username: broadcast.username,
        name: broadcast.user_display_name ?? broadcast.username,
        avatar_url: broadcast.profile_image_url ?? null,
      }
    : null,
  host_id: broadcast.twitter_user_id ?? null,
  post_id: broadcast.tweet_id ?? null,
  watching: toNumber(broadcast.total_watching),
  watched: toNumber(broadcast.total_watched),
  started_at: ms(broadcast.start_ms),
  scheduled_at: ms(broadcast.scheduled_start_ms),
  ended_at: ms(broadcast.end_ms),
  width: broadcast.width ?? null,
  height: broadcast.height ?? null,
  has_replay: broadcast.available_for_replay ?? false,
  cover_url: broadcast.image_url_medium ?? broadcast.image_url ?? broadcast.pre_live_slate_url ?? null,
  // The browser plays it (Safari, Chrome 142+ and Edge natively).
  stream_url: stream?.source?.noRedirectPlaybackUrl ?? stream?.source?.location ?? null,
})
