import type { TelegramPost, TelegramProfile } from '@social-apis/telegram/api-types'
import { definePost, defineProfile } from '../types'
import { telegramApi } from './api'
import { channelPosts, channelSearch, telegramEntry } from './feed'
import { t } from '../../lib/i18n'

const TYPE_LABEL = { channel: 'Canal', group: 'Grupo', user: 'Persona', bot: 'Bot' } as const

// Why the posts can't be seen, by kind of chat.
const NO_POSTS = {
  channel: 'Este canal tiene desactivada su vista pública: sus mensajes solo se ven en Telegram.',
  group: 'Telegram no enseña sin cuenta los mensajes de los grupos, solo su ficha.',
  user: 'Es una persona: Telegram solo enseña su ficha.',
  bot: 'Es un bot: se usa desde Telegram.',
} as const

const usernameOf = (handle: string | undefined) => (handle?.startsWith('@') ? handle.slice(1) : null)

// A channel, group, person or bot: only channels with their public view show their posts.
export const telegramProfile = defineProfile<TelegramProfile>({
  path: telegramApi.user,
  view: (profile) => ({
    username: profile.username,
    name: profile.title,
    avatar: profile.photo_url,
    verified: profile.verified,
    notes: [TYPE_LABEL[profile.type]],
    bio: profile.description,
    stats: [
      { value: profile.subscribers, label: t('counts.subscribers') },
      { value: profile.members, label: t('counts.members') },
      { value: profile.online, label: 'en línea' },
      { value: profile.monthly_users, label: 'usuarios al mes' },
      { value: profile.counters?.photos, label: t('counts.photos') },
      { value: profile.counters?.videos, label: t('counts.videos') },
      { value: profile.counters?.files, label: t('counts.files') },
      { value: profile.counters?.links, label: t('counts.links') },
    ],
    url: profile.url,
    closed: profile.has_preview ? null : NO_POSTS[profile.type],
    followable: profile.has_preview,
  }),
  useTabs: (profile) => [
    {
      id: 'posts',
      label: 'Mensajes',
      path: telegramApi.posts(profile.username),
      load: channelPosts(profile.username),
      empty: 'Este canal no tiene mensajes.',
      search: {
        placeholder: 'Buscar en este canal (texto o #etiqueta)',
        load: (query) => channelSearch(profile.username, query),
        path: (query) => telegramApi.search(profile.username, query),
        empty: (query) => `Ningún mensaje de este canal contiene «${query}».`,
      },
    },
  ],
  notFound: (username) => `Telegram no tiene ningún canal, grupo, persona ni bot público @${username}.`,
})

// One post of a channel (/telegram/@<channel>/<id>) with its comments.
export const telegramPost = definePost<TelegramPost>({
  route: ':handle/:id',
  path: ({ handle, id }) => {
    const username = usernameOf(handle)
    return username && id && /^\d+$/.test(id) ? telegramApi.post(username, id) : null
  },
  view: (post) => ({ entry: telegramEntry(post), key: `${post.channel}/${post.id}`, details: { url: post.url } }),
  notFound: 'Este mensaje no existe, lo han borrado o su canal no tiene vista pública.',
  more: (post) => [
    {
      title: `Más de @${post.channel}`,
      load: channelPosts(post.channel, post.id),
      path: telegramApi.posts(post.channel, { before: post.id }),
      empty: 'No hay posts anteriores.',
    },
  ],
  paths: ({ handle, id }) => {
    const username = usernameOf(handle)
    return username && id ? [telegramApi.comments(username, id, 100)] : []
  },
})
