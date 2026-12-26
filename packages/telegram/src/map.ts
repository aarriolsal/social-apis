// From Telegram's HTML (t.me pages and widgets) to the API's JSON.

import { HTMLElement, NodeType, parse, type Node } from 'node-html-parser'
import { TELEGRAM_URL } from './consts'
import type { TelegramPage } from './types'

const notNull = <T>(value: T | null | undefined): value is T => value != null

// An address only if it is a web one (pictures drawn in the page are left out).
const httpUrl = (value: string | null | undefined) => (value?.startsWith('http') ? value : null)

const dom = (html: string) => parse(html, { blockTextElements: { script: false, style: false, noscript: false } })

const text = (element: HTMLElement | null | undefined) => element?.textContent.replace(/\s+/g, ' ').trim() || null

const SCALES: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9 }

// '9 642 222', '9.64M', '4.25K', '1,234' → a number (rounded for K/M/B).
export const parseCount = (value: string | null | undefined): number | null => {
  const match = value?.replace(/[\s\u00a0,]/g, '').match(/^([\d.]+)([KMB])?$/i)
  if (!match) return null
  const scale = SCALES[match[2]?.toUpperCase() ?? ''] ?? 1
  return Math.round(Number(match[1]) * scale)
}

// The url(...) of an inline background-image.
const backgroundUrl = (element: HTMLElement | null | undefined) => {
  const url = element?.getAttribute('style')?.match(/background-image:url\('([^']+)'\)/)?.[1]
  return url ? (url.startsWith('//') ? `https:${url}` : url) : null
}

const styleNumber = (element: HTMLElement | null | undefined, property: string) => {
  const value = element?.getAttribute('style')?.match(new RegExp(`(?:^|;)\\s*${property}:([\\d.]+)(px|%)`))
  return value ? { value: Number(value[1]), unit: value[2] } : null
}

// '0:42' or '1:02:03' → seconds.
const seconds = (value: string | null) => {
  if (!value) return null
  const parts = value.trim().split(':').map(Number)
  return parts.every((part) => Number.isFinite(part)) ? parts.reduce((total, part) => total * 60 + part, 0) : null
}

// ---------------------------------------------------------------- rich text

export type TelegramLink = { text: string; url: string }

// A message's text as plain text (line breaks kept, emoji as characters) and the links in
// it whose text is not the address itself ("caught" → https://t.me/…), so they aren't lost.
const richText = (element: HTMLElement | null) => {
  if (!element) return { text: '', links: [] as TelegramLink[] }
  const links: TelegramLink[] = []
  const walk = (node: Node): string => {
    if (node.nodeType === NodeType.TEXT_NODE) return node.textContent
    if (!(node instanceof HTMLElement)) return ''
    const tag = node.tagName?.toLowerCase()
    if (tag === 'br') return '\n'
    // Emoji: Telegram draws them as images with the character inside <b>.
    if (node.classList.contains('emoji')) return node.querySelector('b')?.textContent ?? node.textContent
    const inner = node.childNodes.map(walk).join('')
    if (tag === 'a') {
      const href = node.getAttribute('href')
      if (href && !href.startsWith('?q=') && inner.trim() && inner.trim() !== href && !href.endsWith(inner.trim()))
        links.push({ text: inner.trim(), url: href })
      // Hashtag links point at the channel's search: keep the tag as text.
    }
    return inner
  }
  return {
    text: walk(element)
      .replace(/\u00a0/g, ' ')
      .trim(),
    links,
  }
}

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

// ---------------------------------------------------------------- posts

export type TelegramMedia = {
  type: 'photo' | 'video' | 'round_video'
  // The file itself (photos: full size; videos: the MP4), or null when Telegram only shows
  // it in its app (big videos).
  url: string | null
  thumbnail_url: string | null
  width: number | null
  height: number | null
  duration: number | null
}

const mapPhoto = (wrap: HTMLElement): TelegramMedia => {
  const width = styleNumber(wrap, 'width')
  const ratio = styleNumber(wrap.querySelector('.tgme_widget_message_photo'), 'padding-top')
  const pixels = width?.unit === 'px' ? width.value : null
  return {
    type: 'photo',
    url: backgroundUrl(wrap),
    thumbnail_url: backgroundUrl(wrap),
    width: pixels,
    height: pixels && ratio?.unit === '%' ? Math.round((pixels * ratio.value) / 100) : null,
    duration: null,
  }
}

const mapVideo = (player: HTMLElement, round = false): TelegramMedia => {
  const ratio = Number(player.getAttribute('data-ratio')) || null
  const width = styleNumber(player, 'width')?.value ?? null
  return {
    type: round ? 'round_video' : 'video',
    url: player.querySelector('video')?.getAttribute('src') ?? null,
    thumbnail_url: backgroundUrl(player.querySelector('.tgme_widget_message_video_thumb, .tgme_widget_message_roundvideo_thumb')),
    width,
    height: width && ratio ? Math.round(width / ratio) : null,
    duration: seconds(text(player.querySelector('.message_video_duration, .tgme_widget_message_roundvideo_duration'))),
  }
}

// Parts of a message that are another message (the one it replies to) or a link card:
// their pictures are not the message's media.
const OUTSIDE = '.tgme_widget_message_reply, .tgme_widget_message_link_preview'
const own = (message: HTMLElement, selector: string) => message.querySelectorAll(selector).filter((element) => !element.closest(OUTSIDE))

const mapReactions = (message: HTMLElement) =>
  message.querySelectorAll('.tgme_reaction').map((reaction) => ({
    // The emoji, or null for a custom one (Telegram only gives its id) and for Stars.
    emoji: reaction.querySelector('.emoji b')?.textContent ?? null,
    custom_emoji_id: reaction.querySelector('tg-emoji')?.getAttribute('emoji-id') ?? null,
    paid: reaction.classList.contains('tgme_reaction_paid'),
    // The number after the emoji (whose character is also in the text).
    count: parseCount(reaction.textContent.trim().match(/([\d.,]+[KMB]?)$/i)?.[1]),
  }))

const mapPoll = (message: HTMLElement) => {
  const poll = message.querySelector('.tgme_widget_message_poll')
  if (!poll) return null
  return {
    question: text(poll.querySelector('.tgme_widget_message_poll_question')),
    type: text(poll.querySelector('.tgme_widget_message_poll_type')),
    options: poll.querySelectorAll('.tgme_widget_message_poll_option').map((option) => ({
      text: text(option.querySelector('.tgme_widget_message_poll_option_text')),
      percent: parseCount(text(option.querySelector('.tgme_widget_message_poll_option_percent'))?.replace('%', '')),
    })),
    voters: parseCount(text(message.querySelector('.tgme_widget_message_voters'))),
  }
}

const mapLinkPreview = (message: HTMLElement) => {
  const preview = message.querySelector('.tgme_widget_message_link_preview')
  if (!preview) return null
  return {
    url: preview.getAttribute('href') ?? null,
    site: text(preview.querySelector('.link_preview_site_name')),
    title: text(preview.querySelector('.link_preview_title')),
    description: text(preview.querySelector('.link_preview_description')),
    image_url: backgroundUrl(preview.querySelector('.link_preview_image, .link_preview_right_image')),
  }
}

const mapDocument = (message: HTMLElement) => {
  const document = message.querySelector('.tgme_widget_message_document_wrap')
  if (!document) return null
  return {
    kind: document.querySelector('.tgme_widget_message_document_icon')?.classList.contains('audio')
      ? ('audio' as const)
      : ('file' as const),
    title: text(document.querySelector('.tgme_widget_message_document_title')),
    // Size, or the performer of an audio file.
    extra: text(document.querySelector('.tgme_widget_message_document_extra')),
  }
}

const mapVoice = (message: HTMLElement) => {
  const voice = message.querySelector('.tgme_widget_message_voice')
  if (!voice) return null
  return {
    url: voice.getAttribute('src') ?? voice.querySelector('audio')?.getAttribute('src') ?? null,
    duration: seconds(text(message.querySelector('.tgme_widget_message_voice_duration'))),
  }
}

const mapReply = (message: HTMLElement) => {
  const reply = message.querySelector('.tgme_widget_message_reply')
  if (!reply) return null
  const href = reply.getAttribute('href') ?? ''
  return {
    id: Number(href.match(/\/(\d+)(?:\?|$)/)?.[1]) || null,
    url: href || null,
    author: text(reply.querySelector('.tgme_widget_message_author_name')),
    text: text(reply.querySelector('.tgme_widget_message_metatext, .tgme_widget_message_text, .js-message_reply_text')),
  }
}

const mapForward = (message: HTMLElement) => {
  const from = message.querySelector('.tgme_widget_message_forwarded_from_name')
  if (!from) return null
  const href = from.getAttribute('href') ?? from.querySelector('a')?.getAttribute('href') ?? null
  return {
    // Hidden when the original sender doesn't allow linking to them.
    name: text(from),
    // Who signed the original post, if anyone.
    author: text(message.querySelector('.tgme_widget_message_forwarded_from_author'))?.replace(/^\(|\)$/g, '') ?? null,
    url: href,
    username: href?.match(/t\.me\/(?:s\/)?([A-Za-z]\w{3,31})/)?.[1] ?? null,
  }
}

// One post of a channel (the same markup in its web preview and in the post widget).
export const mapPost = (message: HTMLElement) => {
  const [channel, idText] = (message.getAttribute('data-post') ?? '').split('/')
  const content = richText(
    message.querySelector('.tgme_widget_message_text.js-message_text') ?? message.querySelector('.tgme_widget_message_text'),
  )
  const media = [
    ...own(message, '.tgme_widget_message_photo_wrap').map(mapPhoto),
    ...own(message, '.tgme_widget_message_video_player').map((player) => mapVideo(player)),
    ...own(message, '.tgme_widget_message_roundvideo_player').map((player) => mapVideo(player, true)),
  ]
  const sticker = message.querySelector('.tgme_widget_message_sticker')
  const location = message.querySelector('.tgme_widget_message_location_wrap')
  const owner = message.querySelector('.tgme_widget_message_owner_name')
  const meta = text(message.querySelector('.tgme_widget_message_meta')) ?? ''
  const post = {
    id: Number(idText),
    channel,
    url: `${TELEGRAM_URL}/${channel}/${idText}`,
    author: {
      name: text(owner) ?? channel,
      username: channel,
      photo_url: message.querySelector('.tgme_widget_message_user_photo img')?.getAttribute('src') ?? null,
    },
    // Who signed it, in channels that sign their posts.
    signature: text(message.querySelector('.tgme_widget_message_from_author')),
    text: content.text,
    links: content.links,
    created_at: message.querySelector('.tgme_widget_message_date time')?.getAttribute('datetime') ?? null,
    edited: /\bedited\b/.test(meta),
    views: parseCount(text(message.querySelector('.tgme_widget_message_views'))),
    media,
    document: mapDocument(message),
    voice: mapVoice(message),
    sticker: sticker ? { image_url: backgroundUrl(sticker) ?? sticker.querySelector('img')?.getAttribute('src') ?? null } : null,
    location: location
      ? { url: location.getAttribute('href') ?? null, map_url: backgroundUrl(location.querySelector('.tgme_widget_message_location')) }
      : null,
    poll: mapPoll(message),
    link_preview: mapLinkPreview(message),
    reply_to: mapReply(message),
    forwarded_from: mapForward(message),
    reactions: mapReactions(message),
    // «Channel photo updated», «pinned a message»…
    is_service: message.classList.contains('service_message'),
  }
  return {
    ...post,
    // Something Telegram only shows in its app (a game, an unsupported file…).
    incomplete:
      !post.text && !media.length && !post.document && !post.voice && !post.sticker && !post.location && !post.poll && !post.link_preview,
  }
}

const postsOf = (root: HTMLElement) => root.querySelectorAll('.tgme_widget_message[data-post]').map(mapPost)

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
