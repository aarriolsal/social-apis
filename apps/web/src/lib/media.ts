// Whether a gallery item plays (videos and GIFs, which the networks send as videos).
export const isVideo = (item: { type: string }) => ['video', 'gif', 'animated_gif', 'round_video'].includes(item.type)

// GIFs play by themselves, looping and silent.
export const isGif = (item: { type: string }) => item.type === 'gif' || item.type === 'animated_gif'

// Phone-shaped (9:16: a reel, a TikTok), not the usual 4:5 photos, which fit above their text.
// Such a picture goes beside its post's text instead, so the text isn't a screen away from it.
export const isPhoneShaped = (media: readonly { width?: number | null; height?: number | null }[]) => {
  const first = media[0]
  return Boolean(first?.width && first.height && first.height > first.width * 1.4)
}
