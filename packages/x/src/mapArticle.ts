// Articles (X's long posts), as plain blocks the web can draw.

import { X_BASE_URL } from './consts'
import { mapUserRef, toNumber, unwrapTweet } from './map'
import type { XArticle, XArticleData } from './types'

type ArticleBlock = NonNullable<NonNullable<XArticle['content_state']>['blocks']>[number]
type Entities = Map<number, NonNullable<NonNullable<XArticle['content_state']>['entity_map']>[number]['value']>
type Range = { offset: number; length: number }

// The article's images by id, at their original size.
const imagesOf = (article: XArticle) =>
  new Map(
    (article.media_entities ?? []).map((media) => [
      media.media_id,
      {
        url: media.media_info?.original_img_url ?? null,
        width: media.media_info?.original_img_width ?? null,
        height: media.media_info?.original_img_height ?? null,
      },
    ]),
  )

// A block's text cut where a link or a style starts or ends, each piece with what it has.
const spansOf = (block: ArticleBlock, entities: Entities) => {
  const text = block.text
  const links = block.entity_ranges ?? []
  const styles = block.inline_style_ranges ?? []
  const cuts = new Set([0, text.length])
  for (const range of [...links, ...styles]) cuts.add(range.offset).add(range.offset + range.length)
  const points = [...cuts].sort((a, b) => a - b)
  return points.slice(0, -1).flatMap((start, index) => {
    const end = points[index + 1]
    const inside = (range: Range) => range.offset <= start && range.offset + range.length >= end
    const link = links
      .filter(inside)
      .map((range) => entities.get(range.key))
      .find((entity) => entity?.type === 'LINK')
    const styled = (style: string) => styles.some((range) => inside(range) && range.style === style)
    const part = text.slice(start, end)
    return part ? [{ text: part, url: link?.data.url ?? null, bold: styled('Bold'), italic: styled('Italic') }] : []
  })
}

const KINDS: Record<string, string> = {
  unstyled: 'paragraph',
  'header-one': 'heading',
  'header-two': 'heading',
  'header-three': 'subheading',
  'unordered-list-item': 'bullet',
  'ordered-list-item': 'number',
  blockquote: 'quote',
  'code-block': 'code',
}

type Block = {
  // paragraph, heading, subheading, bullet, number, quote, code, image or post (an embedded one)
  kind: string
  spans: ReturnType<typeof spansOf>
  image?: { url: string | null; width: number | null; height: number | null }
  post_id?: string
}

// An image or an embedded post: what an «atomic» block holds.
const atomicBlock = (block: ArticleBlock, entities: Entities, images: ReturnType<typeof imagesOf>): Block[] => {
  const entity = block.entity_ranges?.map((range) => entities.get(range.key)).find(Boolean)
  if (entity?.type === 'MEDIA') {
    return (entity.data.media_items ?? []).flatMap((item) => {
      const image = images.get(item.media_id)
      return image?.url ? [{ kind: 'image', image, spans: [] }] : []
    })
  }
  if (entity?.type === 'TWEET' && entity.data.tweetId) return [{ kind: 'post', post_id: entity.data.tweetId, spans: [] }]
  return []
}

const blocksOf = (article: XArticle): Block[] => {
  const images = imagesOf(article)
  const entities: Entities = new Map((article.content_state?.entity_map ?? []).map((entity) => [Number(entity.key), entity.value]))
  return (article.content_state?.blocks ?? []).flatMap((block): Block[] => {
    if (block.type === 'atomic') return atomicBlock(block, entities, images)
    if (!block.text.trim()) return []
    return [{ kind: KINDS[block.type] ?? 'paragraph', spans: spansOf(block, entities) }]
  })
}

// An article in plain blocks: paragraphs, headings, list items, quotes and images, each
// with its text split in spans (bold, links).
export const mapArticle = (data: XArticleData) => {
  const tweet = unwrapTweet(data.tweet_result_by_rest_id?.result)
  const article = tweet?.article?.article_results?.result
  // fetchArticle only lets through posts with an article: this is X changing its answer.
  if (!tweet || !article) throw new Error('The article came without its post or its text')
  const author = mapUserRef(tweet.core?.user_results?.result)
  const published = article.metadata?.first_published_at_secs
  return {
    id: article.rest_id ?? null,
    post_id: tweet.rest_id,
    url: `${X_BASE_URL}/${author?.username ?? 'i'}/article/${tweet.rest_id}`,
    title: article.title ?? null,
    author,
    cover_url: article.cover_media_results?.result?.media_info?.original_img_url ?? null,
    published_at: published ? new Date(published * 1000).toISOString() : null,
    likes: tweet.counts?.favorite_count ?? null,
    replies: tweet.counts?.reply_count ?? null,
    views: toNumber(tweet.views?.count),
    blocks: blocksOf(article),
  }
}
