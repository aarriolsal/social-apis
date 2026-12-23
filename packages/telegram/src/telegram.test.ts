import { describe, expect, test } from 'bun:test'
import { telegramApi } from './api'
import { mapCard, mapChannelPosts, mapComments, parseCount } from './map'

const CDN = 'https://cdn4.telesco.pe/file'

// A post as t.me/s/<channel> renders it (trimmed to what the mapping reads).
const post = (id: number, inner: string) => `
  <div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="demo/${id}">
    <div class="tgme_widget_message_user"><a href="https://t.me/demo"><i class="tgme_widget_message_user_photo"><img src="${CDN}/avatar.jpg"></i></a></div>
    <div class="tgme_widget_message_bubble">
      <div class="tgme_widget_message_author"><a class="tgme_widget_message_owner_name" href="https://t.me/demo"><span dir="auto">Demo</span></a></div>
      ${inner}
      <div class="tgme_widget_message_footer"><div class="tgme_widget_message_info">
        <span class="tgme_widget_message_views">2.81M</span>
        <span class="tgme_widget_message_meta">edited <a class="tgme_widget_message_date" href="https://t.me/demo/${id}"><time datetime="2026-11-16T17:06:39+00:00">17:06</time></a></span>
      </div></div>
    </div></div></div>`

const channelPage = (posts: string) => ({
  url: 'https://t.me/s/demo',
  html: `<html><head><link rel="prev" href="/s/demo?before=10"><link rel="next" href="/s/demo?after=12"></head><body>
    <div class="tgme_channel_info"></div><section class="tgme_channel_history">${posts}</section></body></html>`,
})

describe('mapChannelPosts', () => {
  const page = mapChannelPosts(
    channelPage(
      post(
        11,
        `<a class="tgme_widget_message_photo_wrap" href="https://t.me/demo/11" style="width:500px;background-image:url('${CDN}/photo.jpg')"><div class="tgme_widget_message_photo" style="width:100%;padding-top:50%"></div></a>
         <div class="tgme_widget_message_text js-message_text">Hola <i class="emoji"><b>😀</b></i><br/>mira <a href="https://example.com/a">esto</a> y <a href="?q=%23tag">#tag</a></div>
         <a class="tgme_widget_message_link_preview" href="https://example.com/a"><div class="link_preview_site_name">Example</div><div class="link_preview_title">A</div></a>
         <div class="tgme_widget_message_reactions"><span class="tgme_reaction"><i class="emoji"><b>👍</b></i>1.2K</span><span class="tgme_reaction tgme_reaction_paid">48</span></div>`,
      ) + post(12, `<div class="tgme_widget_message_text js-message_text">Solo texto</div>`),
    ),
    'demo',
  )
  const [first] = page.posts

  test('reads the text, its links and emoji', () => {
    expect(first.text).toBe('Hola 😀\nmira esto y #tag')
    expect(first.links).toEqual([{ text: 'esto', url: 'https://example.com/a' }])
  })

  test('reads media, preview, reactions, views and dates', () => {
    expect(first.media).toEqual([
      { type: 'photo', url: `${CDN}/photo.jpg`, thumbnail_url: `${CDN}/photo.jpg`, width: 500, height: 250, duration: null },
    ])
    expect(first.link_preview?.title).toBe('A')
    expect(first.reactions.map((item) => [item.emoji, item.count, item.paid])).toEqual([
      ['👍', 1200, false],
      [null, 48, true],
    ])
    expect(first.views).toBe(2_810_000)
    expect(first.edited).toBe(true)
    expect(first.created_at).toBe('2026-11-16T17:06:39+00:00')
    expect(first.url).toBe('https://t.me/demo/11')
  })

  test('gives where the channel continues', () => {
    expect([page.next_before, page.next_after]).toEqual([10, 12])
    expect(page.posts[1].incomplete).toBe(false)
  })
})

test('mapCard tells channels, groups and bots apart', () => {
  const card = (extra: string, action = 'View in Telegram') => ({
    url: 'https://t.me/x',
    html: `<div class="tgme_page_title"><span dir="auto">Name</span><i class="verified-icon">✔</i></div><div class="tgme_page_extra">${extra}</div><a class="tgme_action_button_new">${action}</a>`,
  })
  expect(mapCard(card('9 642 222 subscribers'), 'x')).toMatchObject({
    type: 'channel',
    subscribers: 9_642_222,
    title: 'Name',
    verified: true,
  })
  expect(mapCard(card('91 423 members, 4 567 online'), 'x')).toMatchObject({ type: 'group', members: 91_423, online: 4_567 })
  expect(mapCard(card('7 772 708 monthly users', 'Start Bot'), 'x')).toMatchObject({ type: 'bot', monthly_users: 7_772_708 })
  expect(mapCard(card('@ana', 'Send Message'), 'ana').type).toBe('user')
})

test('mapComments reads the discussion widget', () => {
  const page = {
    url: 'https://t.me/demo/1?embed=1&discussion=1',
    html: `<div class="tgme_post_discussion_header"><span class="js-header">2 comments</span></div><div class="tgme_post_discussion js-message_history">
      <div class="tgme_widget_message" data-post-id="5"><div class="tgme_widget_message_author"><span class="tgme_widget_message_author_name"><span class="name">Ana</span></span></div>
      <div class="tgme_widget_message_text js-message_text">Hola</div><a class="tgme_widget_message_date"><time datetime="2026-12-23T11:09:00+00:00"></time></a></div></div>`,
  }
  const comments = mapComments(page, 'demo', 1)
  expect(comments).toMatchObject({ available: true, total: 2 })
  expect(comments.comments[0]).toMatchObject({ id: 5, text: 'Hola', author: { name: 'Ana' } })
  expect(mapComments({ url: '', html: 'Discussion is not available at the moment.' }, 'demo', 1).available).toBe(false)
})

test('parseCount', () => {
  expect([parseCount('9 642 222'), parseCount('9.64M'), parseCount('4.25K'), parseCount('1,234'), parseCount('x')]).toEqual([
    9_642_222,
    9_640_000,
    4_250,
    1_234,
    null,
  ])
})

describe('telegramApi', () => {
  // Answered before asking Telegram: no network needed.
  const status = async (path: string) => (await telegramApi.routes.request(path)).status

  test('checks its parameters', async () => {
    expect(await status('/channels/durov/posts?before=1&after=2')).toBe(400)
    expect(await status('/channels/durov/search')).toBe(400)
    expect(await status('/channels/durov/posts/1/comments?limit=500')).toBe(400)
    expect(await status('/search/users')).toBe(400)
  })

  test('an impossible @name or post number is not found', async () => {
    expect(await status('/users/a-b')).toBe(404)
    expect(await status('/channels/durov/posts/abc')).toBe(404)
  })
})
