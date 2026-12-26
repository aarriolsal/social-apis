import { describe, expect, test } from 'bun:test'
import { dom } from '../src/mapHtml'
import { mapPost } from '../src/mapPost'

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

const message = (id: number, inner: string) => {
  const found = dom(post(id, inner)).querySelector('.tgme_widget_message')
  if (!found) throw new Error('no message in the fixture')
  return mapPost(found)
}

describe('mapPost', () => {
  const first = message(
    11,
    `<a class="tgme_widget_message_photo_wrap" href="https://t.me/demo/11" style="width:500px;background-image:url('${CDN}/photo.jpg')"><div class="tgme_widget_message_photo" style="width:100%;padding-top:50%"></div></a>
     <div class="tgme_widget_message_text js-message_text">Hola <i class="emoji"><b>😀</b></i><br/>mira <a href="https://example.com/a">esto</a> y <a href="?q=%23tag">#tag</a></div>
     <a class="tgme_widget_message_link_preview" href="https://example.com/a"><div class="link_preview_site_name">Example</div><div class="link_preview_title">A</div></a>
     <div class="tgme_widget_message_reactions"><span class="tgme_reaction"><i class="emoji"><b>👍</b></i>1.2K</span><span class="tgme_reaction tgme_reaction_paid">48</span></div>`,
  )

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

  test('a post with nothing it can show is marked incomplete', () => {
    expect(message(13, '').incomplete).toBe(true)
    expect(message(12, '<div class="tgme_widget_message_text js-message_text">Solo texto</div>').incomplete).toBe(false)
  })
})
