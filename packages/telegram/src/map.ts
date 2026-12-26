// From Telegram's HTML (t.me pages and widgets) to the API's JSON.

import { HTMLElement } from 'node-html-parser'
import { TELEGRAM_URL } from './consts'
import type { TelegramPage } from './types'
import { dom, httpUrl, notNull, parseCount, richText, text } from './mapHtml'
import { mapPhoto, mapPost, mapReactions, own, postsOf } from './mapPost'

export { parseCount, type TelegramLink } from './mapHtml'
export { mapPost, type TelegramMedia } from './mapPost'

// ---------------------------------------------------------------- cards (t.me/<name>)

export type TelegramChatType = 'channel' | 'group' | 'user' | 'bot'

// The card of a public @name: what t.me/<name> shows.
export const mapCard = (found: TelegramPage, username: string) => {
  const root = dom(found.html)
  const extras = root.querySelectorAll('.tgme_page_extra').map((item) => text(item) ?? '')
  const figures = extras.find((item) => /subscriber|member|monthly user|online/.test(item)) ?? ''
  const action = text(root.querySelector('.tgme_action_button_new')) ?? ''
  const context = text(root.querySelector('.tgme_page_context_link')) ?? ''
  const type: TelegramChatType =
    /subscriber/.test(figures) || /Preview channel/.test(context)
      ? 'channel'
      : /member/.test(figures)
        ? 'group'
        : /Start Bot/i.test(action) || /monthly user/.test(figures)
          ? 'bot'
          : 'user'
  const figure = (label: string) => parseCount(figures.match(new RegExp(`([\\d\\s\\u00a0,.]+[KMB]?)\\s*${label}`))?.[1])
  const description = root.querySelector('.tgme_page_description')
  return {
    username:
      root
        .querySelector('.tgme_page_extra')
        ?.textContent.trim()
        .match(/^@(\w+)/)?.[1] ?? username,
    type,
    // The title without the verified badge's «✔».
    title: text(root.querySelector('.tgme_page_title span[dir="auto"]') ?? root.querySelector('.tgme_page_title')) ?? username,
    description: description ? richText(description).text || null : null,
    photo_url: root.querySelector('.tgme_page_photo_image')?.getAttribute('src') ?? null,
    verified: Boolean(root.querySelector('.tgme_page_title .verified-icon')),
    subscribers: type === 'channel' ? figure('subscriber') : null,
    members: type === 'group' ? figure('member') : null,
    online: type === 'group' ? figure('online') : null,
    monthly_users: type === 'bot' ? figure('monthly user') : null,
    url: `${TELEGRAM_URL}/${username}`,
  }
}

// ---------------------------------------------------------------- channels (t.me/s/<name>)

// Where the page continues: older posts (before) and newer ones (after), from its links.
const pagination = (root: HTMLElement) => {
  const cursor = (rel: string, key: string) =>
    Number(
      root
        .querySelector(`link[rel="${rel}"]`)
        ?.getAttribute('href')
        ?.match(new RegExp(`[?&]${key}=(\\d+)`))?.[1],
    ) || null
  return { next_before: cursor('prev', 'before'), next_after: cursor('next', 'after') }
}

// The channel as its web preview shows it: title, photo, description and counters.
export const mapChannelInfo = (found: TelegramPage) => {
  const root = dom(found.html)
  const info = root.querySelector('.tgme_channel_info')
  const counters = Object.fromEntries(
    (info?.querySelectorAll('.tgme_channel_info_counter') ?? []).map((counter) => [
      text(counter.querySelector('.counter_type'))?.replace(/s$/, '') ?? '',
      parseCount(text(counter.querySelector('.counter_value'))),
    ]),
  )
  const description = info?.querySelector('.tgme_channel_info_description')
  return {
    title: text(info?.querySelector('.tgme_channel_info_header_title')),
    username: text(info?.querySelector('.tgme_channel_info_header_username'))?.replace(/^@/, '') ?? null,
    photo_url: info?.querySelector('.tgme_page_photo_image img')?.getAttribute('src') ?? null,
    verified: Boolean(info?.querySelector('.verified-icon')),
    description: description ? richText(description).text || null : null,
    subscribers: counters.subscriber ?? null,
    photos: counters.photo ?? null,
    videos: counters.video ?? null,
    files: counters.file ?? null,
    links: counters.link ?? null,
  }
}

// A page of a channel's posts, newest last as Telegram sends them.
export const mapChannelPosts = (found: TelegramPage, username: string) => {
  const root = dom(found.html)
  return { username, posts: postsOf(root), ...pagination(root) }
}

// A search inside a channel.
export const mapChannelSearch = (found: TelegramPage, username: string, query: string) => {
  const root = dom(found.html)
  return { username, query, posts: postsOf(root), next_before: pagination(root).next_before }
}

// The card of a @name, plus its channel preview's counters when it has one.
export const mapProfile = ({ card, preview }: { card: TelegramPage; preview: TelegramPage | null }, username: string) => {
  const base = mapCard(card, username)
  const channel = preview ? mapChannelInfo(preview) : null
  return {
    ...base,
    subscribers: base.subscribers ?? channel?.subscribers ?? null,
    // A channel whose posts can be read here (some turn their web preview off).
    has_preview: Boolean(preview),
    counters: channel ? { photos: channel.photos, videos: channel.videos, files: channel.files, links: channel.links } : null,
  }
}

// One post, from its widget.
export const mapPostPage = (found: TelegramPage) => {
  const message = dom(found.html).querySelector('.tgme_widget_message[data-post]')
  return message ? mapPost(message) : null
}

// ---------------------------------------------------------------- comments

export const mapComments = (found: TelegramPage, username: string, id: number) => {
  const root = dom(found.html)
  const comments = root
    .querySelectorAll('.tgme_post_discussion .tgme_widget_message[data-post-id]')
    .map((comment) => {
      const author = comment.querySelector('.tgme_widget_message_author_name')
      const replyTo = comment.querySelector('.tgme_widget_message_reply')
      return {
        id: Number(comment.getAttribute('data-post-id')),
        author: {
          name: text(author?.querySelector('.name') ?? author) ?? 'Telegram',
          // People without a public @name have only a letter-in-a-circle picture.
          photo_url: httpUrl(comment.querySelector('.tgme_widget_message_user_photo img')?.getAttribute('src')),
          url:
            author?.closest('a')?.getAttribute('href') ??
            comment.querySelector('.tgme_widget_message_user a')?.getAttribute('href') ??
            null,
        },
        text: richText(comment.querySelector('.tgme_widget_message_text.js-message_text')).text,
        media: own(comment, '.tgme_widget_message_photo_wrap').map(mapPhoto),
        reply_to_author: replyTo ? text(replyTo.querySelector('.tgme_widget_message_author_name')) : null,
        reactions: mapReactions(comment),
        created_at: comment.querySelector('.tgme_widget_message_date time')?.getAttribute('datetime') ?? null,
      }
    })
    .filter(notNull)
  const total = Number(
    root
      .querySelector('.tgme_post_discussion_header .js-header')
      ?.textContent.match(/(\d[\d\s,]*)/)?.[1]
      ?.replace(/\D/g, ''),
  )
  return {
    username,
    post_id: id,
    // Without a discussion group a post has no comments.
    available: !/Discussion is not available/.test(found.html),
    total: Number.isFinite(total) && total > 0 ? total : comments.length,
    comments,
  }
}
