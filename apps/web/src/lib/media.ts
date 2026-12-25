// Whether a gallery item plays (videos and GIFs, which the networks send as videos).
export const isVideo = (item: { type: string }) => ['video', 'gif', 'animated_gif', 'round_video'].includes(item.type)

// GIFs play by themselves, looping and silent.
export const isGif = (item: { type: string }) => item.type === 'gif' || item.type === 'animated_gif'

// A single phone-shaped picture (9:16: a reel, a TikTok), not the usual 4:5 photos, which fit above their text.
// Such a picture goes beside its post's text instead, so the text isn't a screen away from it.
export const isPhoneShaped = (media: readonly { width?: number | null; height?: number | null }[]) => {
  // Only on its own: several go in their usual mosaic, under the text.
  if (media.length !== 1) return false
  const [only] = media
  return Boolean(only.width && only.height && only.height > only.width * 1.4)
}
