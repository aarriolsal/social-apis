import type { NetworkDefinition } from './types'

// A network on its way: shown with «Próximamente» in the menu and the home page, with what
// it will offer. Its icon is already in public/networks/<id>.png. When it's ready, it gets
// its folder and definition (docs/ADDING_A_NETWORK.md) and leaves this list.
export type UpcomingNetwork = Pick<NetworkDefinition, 'id' | 'name' | 'color' | 'tagline'>

export const UPCOMING: UpcomingNetwork[] = [
  { id: 'youtube', name: 'YouTube', color: '#ff0033', tagline: 'Canales, vídeos con sus comentarios, directos y tendencias.' },
  { id: 'facebook', name: 'Facebook', color: '#0866ff', tagline: 'Páginas públicas y sus publicaciones.' },
  { id: 'reddit', name: 'Reddit', color: '#ff4500', tagline: 'Subreddits, hilos con comentarios y búsqueda.' },
  { id: 'linkedin', name: 'LinkedIn', color: '#0a66c2', tagline: 'Páginas de empresa y publicaciones públicas.' },
  { id: 'bluesky', name: 'Bluesky', color: '#1185fe', tagline: 'Perfiles, posts con hilos, feeds y búsqueda (su API es abierta).' },
  { id: 'mastodon', name: 'Mastodon', color: '#6364ff', tagline: 'Perfiles y posts de cualquier instancia, etiquetas y tendencias.' },
  { id: 'pinterest', name: 'Pinterest', color: '#e60023', tagline: 'Perfiles, tableros y pines.' },
  { id: 'twitch', name: 'Twitch', color: '#9146ff', tagline: 'Canales, directos en emisión y clips.' },
  { id: 'kick', name: 'Kick', color: '#53fc18', tagline: 'Canales, directos y clips.' },
  { id: 'tumblr', name: 'Tumblr', color: '#001935', tagline: 'Blogs, posts y etiquetas.' },
  { id: 'snapchat', name: 'Snapchat', color: '#fffc00', tagline: 'Perfiles públicos y Spotlight.' },
  { id: 'vk', name: 'VK', color: '#0077ff', tagline: 'Perfiles, comunidades y publicaciones públicas.' },
]
