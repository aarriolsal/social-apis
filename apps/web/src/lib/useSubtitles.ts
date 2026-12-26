// A video's subtitles in the app's player: asked for once it starts, the one last chosen shown
// by itself, and its current lines read here instead of drawn by the browser (they would go
// under the controls), so the player puts them above them, in full screen too.
import { useEffect, useState, type RefObject } from 'react'
import type { SubtitleTrack } from './media'
import { preferences, setPreference } from './preferences'

// Which of a video's tracks to show by itself: the one last chosen (or of its language), if any.
export const preferredTrack = (tracks: SubtitleTrack[]) => {
  // The language last chosen ('off': none), for the next videos.
  const chosen = preferences().subtitles
  if (chosen === 'off') return null
  const base = (code: string) => code.split('-')[0].toLowerCase().slice(0, 2)
  const index = tracks.findIndex((track) => track.language === chosen)
  const near = index >= 0 ? index : tracks.findIndex((track) => base(track.language) === base(chosen))
  return near >= 0 ? near : null
}

// The lines a track says now, in one text.
const cueText = (track: TextTrack) =>
  Array.from(track.activeCues ?? [])
    .map((item) => (item instanceof VTTCue ? item.text : ''))
    .join('\n')

// `active`: the video started (a GIF never has any).
export const useSubtitles = (
  video: RefObject<HTMLVideoElement | null>,
  load: (() => Promise<SubtitleTrack[]>) | undefined,
  active: boolean,
) => {
  const [tracks, setTracks] = useState<SubtitleTrack[]>([])
  const [shown, setShown] = useState<number | null>(null)
  const [cue, setCue] = useState('')

  useEffect(() => {
    if (!active || !load) return
    let cancelled = false
    load()
      .then((found) => {
        if (cancelled) return
        setTracks(found)
        setShown(preferredTrack(found))
      })
      // Without subtitles it plays the same: no «CC».
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [active, load])

  useEffect(() => {
    const list = video.current?.textTracks
    if (!list) return
    for (let index = 0; index < list.length; index++) list[index].mode = index === shown ? 'hidden' : 'disabled'
    const track = shown === null ? null : list[shown]
    setCue('')
    if (!track) return
    const onChange = () => setCue(cueText(track))
    track.addEventListener('cuechange', onChange)
    onChange()
    return () => track.removeEventListener('cuechange', onChange)
  }, [video, shown, tracks])

  // Off, then each language in turn; kept for the next videos.
  const next = () => {
    const following = shown === null ? 0 : shown + 1 < tracks.length ? shown + 1 : null
    setShown(following)
    setPreference('subtitles', following === null ? 'off' : tracks[following].language)
  }

  return { tracks, shown, cue, next }
}
