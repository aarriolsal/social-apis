// A video's subtitles. X doesn't give them with the post: they're a track of its HLS playlist
// (often auto-generated), cut into WebVTT pieces with X's own word-timing tags. Here they're
// listed and joined into one plain WebVTT file a <track> can play.
import { graphql } from './client'
import { REQUEST_TIMEOUT_MS, USER_AGENT } from './consts'
import { unwrapTweet, type SubtitleTrack } from './map'
import { QUERIES, TWEET_FLAGS } from './queries'
import type { XTweetData } from './types'

const attributesOf = (line: string) =>
  Object.fromEntries([...line.matchAll(/([A-Z0-9-]+)=("([^"]*)"|[^,]*)/g)].map((match) => [match[1], match[3] ?? match[2]]))

// The subtitle tracks of an HLS master playlist (their URLs resolved against it).
export const parseSubtitleTracks = (master: string, base: string): SubtitleTrack[] =>
  master
    .split('\n')
    .filter((line) => line.startsWith('#EXT-X-MEDIA:') && line.includes('TYPE=SUBTITLES'))
    .map((line) => attributesOf(line.slice('#EXT-X-MEDIA:'.length)))
    .filter((track) => track.URI && track.LANGUAGE)
    .map((track) => ({
      language: track.LANGUAGE,
      name: (track.NAME ?? track.LANGUAGE).replace(/\s*\(auto-generated\)$/, ''),
      auto: /auto-generated/.test(`${track.NAME ?? ''} ${track.CHARACTERISTICS ?? ''}`),
      uri: new URL(track.URI, base).href,
    }))

// The pieces of a media playlist, in order.
export const playlistSegments = (playlist: string, base: string) =>
  playlist
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => new URL(line, base).href)

// The pieces as one WebVTT file: only their cues (not each one's header), without X's tags.
export const joinVtt = (pieces: string[]) => {
  const cues = pieces.flatMap((piece) =>
    piece
      .replace(/\r\n/g, '\n')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter((block) => block.includes('-->') && !/^(WEBVTT|NOTE|STYLE|X-TIMESTAMP-MAP)/.test(block)),
  )
  const clean = cues.map((cue) => cue.replace(/<\/?X-[^>]*>/g, ''))
  return `WEBVTT\n\n${clean.join('\n\n')}\n`
}

const getText = async (url: string) => {
  const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`HTTP ${response.status} from ${new URL(url).host}`)
  }
  return response.text()
}

type Tweet = NonNullable<ReturnType<typeof unwrapTweet>>
type MediaItem = ReturnType<typeof mediaOf>[number] | undefined

// A post's photos and videos, wherever this answer put them.
const mediaOf = (tweet: Tweet) => tweet.media_entities2 ?? tweet.legacy?.extended_entities?.media ?? tweet.legacy?.entities?.media ?? []

const hlsUrl = (item: MediaItem) =>
  item?.video_info?.variants?.find((variant) => variant.content_type === 'application/x-mpegURL')?.url ?? null

// The HLS playlist of a post's video (`media`: its place among the post's photos and videos).
const videoPlaylist = async (id: string, media: number) => {
  const data = await graphql<XTweetData>(QUERIES.TWEET, { restId: id, withFocalTweet: true, ...TWEET_FLAGS })
  const tweet = unwrapTweet(data.tweet_result_by_rest_id?.result)
  if (!tweet) return null
  return hlsUrl(mediaOf(unwrapTweet(tweet.legacy?.retweeted_status_results?.result) ?? tweet)[media])
}

// The subtitle tracks of a post's video: null when there's no such post or video.
export const fetchSubtitleTracks = async ({ id, media }: { id: string; media: number }) => {
  const playlist = await videoPlaylist(id, media)
  if (!playlist) return null
  return parseSubtitleTracks(await getText(playlist), playlist)
}

// One of its tracks as WebVTT: null when the video has none in that language.
export const fetchSubtitles = async ({ id, media, language }: { id: string; media: number; language: string }) => {
  const track = (await fetchSubtitleTracks({ id, media }))?.find((item) => item.language === language)
  if (!track) return null
  const segments = playlistSegments(await getText(track.uri), track.uri)
  return joinVtt(await Promise.all(segments.map(getText)))
}
