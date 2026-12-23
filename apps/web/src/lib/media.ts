// Whether a gallery item plays (videos and GIFs, which the networks send as videos).
export const isVideo = (item: { type: string }) => ['video', 'gif', 'animated_gif', 'round_video'].includes(item.type)

// GIFs play by themselves, looping and silent.
export const isGif = (item: { type: string }) => item.type === 'gif' || item.type === 'animated_gif'
