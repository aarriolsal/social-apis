import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { XArticle, XArticleBlock, XPostBody } from '@social-apis/x/api-types'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { formatDate } from '../../lib/format'
import { resolveXLink } from './links'
import { MediaGallery } from '../../components/MediaGallery'

const Spans = ({ block }: { block: XArticleBlock }) => (
  <>
    {block.spans.map((span, index) => {
      let node: ReactNode = span.text
      if (span.bold) node = <strong>{node}</strong>
      if (span.italic) node = <em>{node}</em>
      if (span.url) {
        const inside = resolveXLink(span.url)
        node = inside ? (
          <Link to={inside}>{node}</Link>
        ) : (
          <a href={span.url} target="_blank" rel="noreferrer noopener">
            {node}
          </a>
        )
      }
      return <Fragment key={index}>{node}</Fragment>
    })}
  </>
)

// Consecutive list items go in one list.
const group = (blocks: XArticleBlock[]) => {
  const out: { kind: string; blocks: XArticleBlock[] }[] = []
  for (const block of blocks) {
    const last = out.at(-1)
    if (last && last.kind === block.kind && (block.kind === 'bullet' || block.kind === 'number')) last.blocks.push(block)
    else out.push({ kind: block.kind, blocks: [block] })
  }
  return out
}

const Block = ({ kind, blocks }: { kind: string; blocks: XArticleBlock[] }) => {
  const block = blocks[0]
  switch (kind) {
    case 'heading':
      return (
        <h2>
          <Spans block={block} />
        </h2>
      )
    case 'subheading':
      return (
        <h3>
          <Spans block={block} />
        </h3>
      )
    case 'bullet':
    case 'number': {
      const items = blocks.map((item, index) => (
        <li key={index}>
          <Spans block={item} />
        </li>
      ))
      return kind === 'bullet' ? <ul>{items}</ul> : <ol>{items}</ol>
    }
    case 'quote':
      return (
        <blockquote>
          <Spans block={block} />
        </blockquote>
      )
    case 'code':
      return (
        <pre>
          <Spans block={block} />
        </pre>
      )
    case 'image':
      return block.image?.url ? (
        <MediaGallery
          media={[
            {
              type: 'photo',
              url: block.image.url,
              thumbnail_url: null,
              width: block.image.width ?? null,
              height: block.image.height ?? null,
            },
          ]}
          name="x-article"
        />
      ) : null
    case 'post':
      return block.post_id ? (
        <p>
          <Link to={`/x/status/${block.post_id}`} className="text-button">
            Ver el post citado
          </Link>
        </p>
      ) : null
    default:
      return (
        <p>
          <Spans block={block} />
        </p>
      )
  }
}

// The whole article a post publishes, to read here.
export const ArticleView = ({ postId }: { postId: string }) => {
  const article = useApi<XArticle>(xApi.article(postId))
  return (
    <Async state={article} rows={3}>
      {(data) => (
        <article className="x-article">
          {data.cover_url && (
            <div className="x-article-cover">
              <MediaGallery
                media={[{ type: 'photo', url: data.cover_url, thumbnail_url: null, width: null, height: null }]}
                name={`x-article-${postId}`}
              />
            </div>
          )}
          <p className="muted">Artículo{data.published_at && ` · ${formatDate(data.published_at)}`}</p>
          <h1>{data.title}</h1>
          {data.author && (
            <p className="muted">
              Por <Link to={`/x/@${data.author.username}`}>{data.author.name}</Link>
            </p>
          )}
          <div className="x-article-body">
            {group(data.blocks).map((item, index) => (
              <Block key={index} kind={item.kind} blocks={item.blocks} />
            ))}
          </div>
        </article>
      )}
    </Async>
  )
}

// In a post that publishes an article: its cover and title, opening the post with the article.
export const ArticleCard = ({ post }: { post: XPostBody }) =>
  post.article ? (
    <Link to={`/x/status/${post.id}`} className="link-card x-article-card">
      {post.article.cover_url && <img src={post.article.cover_url} alt="" loading="lazy" />}
      <span>
        <small>Artículo de X</small>
        <strong>{post.article.title}</strong>
        {post.article.preview && <span className="muted">{post.article.preview.slice(0, 160)}…</span>}
      </span>
    </Link>
  ) : null
