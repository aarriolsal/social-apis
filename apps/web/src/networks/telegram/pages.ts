import type { TelegramPost, TelegramProfile } from '@social-apis/telegram/api-types'
import { definePost, defineProfile } from '../types'
import { telegramApi } from './api'
import { channelPosts, channelSearch, telegramEntry } from './feed'
import { t } from '../../lib/i18n'

const TYPE_LABEL = {
  channel: t('telegram.type.channel'),
  group: t('telegram.type.group'),
  user: t('telegram.type.user'),
  bot: t('telegram.type.bot'),
} as const

// Why the posts can't be seen, by kind of chat.
const NO_POSTS = {
  channel: t('telegram.closed.channel'),
  group: t('telegram.closed.group'),
  user: t('telegram.closed.user'),
  bot: t('telegram.closed.bot'),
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
      { value: profile.online, label: t('counts.online') },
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
      label: t('telegram.messages'),
      path: telegramApi.posts(profile.username),
      load: channelPosts(profile.username),
      empty: t('telegram.noMessages'),
      search: {
        placeholder: t('telegram.searchPlaceholder'),
        load: (query) => channelSearch(profile.username, query),
        path: (query) => telegramApi.search(profile.username, query),
        empty: (query) => t('telegram.noMatch', { query }),
      },
    },
  ],
  notFound: (username) => t('telegram.profileNotFound', { username }),
})

// One post of a channel (/telegram/@<channel>/<id>) with its comments.
export const telegramPost = definePost<TelegramPost>({
  route: ':handle/:id',
  path: ({ handle, id }) => {
    const username = usernameOf(handle)
    return username && id && /^\d+$/.test(id) ? telegramApi.post(username, id) : null
  },
  view: (post) => ({ entry: telegramEntry(post), key: `${post.channel}/${post.id}`, details: { url: post.url } }),
  notFound: t('telegram.postNotFound'),
  more: (post) => [
    {
      title: t('net.moreFrom', { username: post.channel }),
      load: channelPosts(post.channel, post.id),
      path: telegramApi.posts(post.channel, { before: post.id }),
      empty: t('telegram.noEarlier'),
    },
  ],
  paths: ({ handle, id }) => {
    const username = usernameOf(handle)
    return username && id ? [telegramApi.comments(username, id, 100)] : []
  },
})
