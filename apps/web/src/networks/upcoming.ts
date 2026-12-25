import type { NetworkDefinition } from './types'
import { t } from '../lib/i18n'

// A network on its way: shown with «Próximamente» in the menu and the home page, with what
// it will offer. Its icon is already in public/networks/<id>.png. When it's ready, it gets
// its folder and definition (docs/ADDING_A_NETWORK.md) and leaves this list.
export type UpcomingNetwork = Pick<NetworkDefinition, 'id' | 'name' | 'color' | 'tagline'>

export const UPCOMING: UpcomingNetwork[] = [
  { id: 'youtube', name: 'YouTube', color: '#ff0033', tagline: t('upcoming.youtube') },
  { id: 'facebook', name: 'Facebook', color: '#0866ff', tagline: t('upcoming.facebook') },
  { id: 'reddit', name: 'Reddit', color: '#ff4500', tagline: t('upcoming.reddit') },
  { id: 'linkedin', name: 'LinkedIn', color: '#0a66c2', tagline: t('upcoming.linkedin') },
  { id: 'bluesky', name: 'Bluesky', color: '#1185fe', tagline: t('upcoming.bluesky') },
  { id: 'mastodon', name: 'Mastodon', color: '#6364ff', tagline: t('upcoming.mastodon') },
  { id: 'pinterest', name: 'Pinterest', color: '#e60023', tagline: t('upcoming.pinterest') },
  { id: 'twitch', name: 'Twitch', color: '#9146ff', tagline: t('upcoming.twitch') },
  { id: 'kick', name: 'Kick', color: '#53fc18', tagline: t('upcoming.kick') },
  { id: 'tumblr', name: 'Tumblr', color: '#001935', tagline: t('upcoming.tumblr') },
  { id: 'snapchat', name: 'Snapchat', color: '#fffc00', tagline: t('upcoming.snapchat') },
  { id: 'vk', name: 'VK', color: '#0077ff', tagline: t('upcoming.vk') },
]
