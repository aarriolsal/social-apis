// A Telegram message, from its widget's HTML: text, media, poll, reply, forward, reactions.
import { HTMLElement } from 'node-html-parser'
import { TELEGRAM_URL } from './consts'
import { backgroundUrl, parseCount, richText, seconds, styleNumber, text } from './mapHtml'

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

export const mapPhoto = (wrap: HTMLElement): TelegramMedia => {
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
export const own = (message: HTMLElement, selector: string) =>
  message.querySelectorAll(selector).filter((element) => !element.closest(OUTSIDE))

export const mapReactions = (message: HTMLElement) =>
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

export const postsOf = (root: HTMLElement) => root.querySelectorAll('.tgme_widget_message[data-post]').map(mapPost)
