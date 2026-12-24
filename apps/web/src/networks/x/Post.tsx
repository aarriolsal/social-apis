import { useTab, type Tab } from '../../lib/useTab'
import { useParams } from 'react-router'
import type { XPostPage as XPostPageData, XPostReplies, XProfileTab, XUserPosts } from '@social-apis/x/api-types'
import { PostLayout } from '../../components/PostLayout'
import { useConnected } from '../../lib/accounts'
import { PagedPostList } from './PagedPostList'
import { JsonLinks } from '../../components/JsonLinks'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { xApi } from './api'
import { formatDate, formatFullCount } from '../../lib/format'
import { useRecordVisit } from '../../lib/library'
import { ArticleView } from './Article'
import { PostBody, PostList } from './PostCard'
import { NETWORK } from './shared'

// More of its author: with the account, all their posts page by page; without, the 5 X shows.
const AuthorPosts = ({ post, username }: { post: XPostPageData; username: string }) => {
  const connected = useConnected('x')
  const timeline = useApi<XProfileTab>(connected ? xApi.userTimeline(username, 'posts') : null)
  const latest = useApi<XUserPosts>(connected === false ? xApi.userPosts(username) : null)
  if (connected)
    return (
      <Async state={timeline} rows={2}>
        {(data) => (
          <PagedPostList
            key={post.id}
            initial={data.posts.filter((other) => other.id !== post.id)}
            cursor={data.next_cursor}
            pathFor={(cursor) => xApi.userTimeline(username, 'posts', cursor)}
            empty="No tiene más posts."
          />
        )}
      </Async>
    )
  return (
    <Async state={latest} rows={2}>
      {(data) => <PostList posts={data.posts.filter((other) => other.id !== post.id)} empty="X no enseña más posts sin sesión." />}
    </Async>
  )
}

const PostView = ({ post }: { post: XPostPageData }) => (
  <PostLayout
    post={
      <>
        {/* The posts it replies to, joined to it by the conversation line. */}
        <article className="post-card">
          {post.parents.map((parent) => (
            <PostBody key={parent.id} post={parent} connected />
          ))}
          <div className="highlight">
            <PostBody post={post} article={false} />
          </div>
          <p className="muted post-detail-meta">
            {post.created_at && formatDate(post.created_at)}
            {post.views != null && ` · ${formatFullCount(post.views)} visualizaciones`}
            {post.bookmarks > 0 && ` · ${formatFullCount(post.bookmarks)} guardados`}
          </p>
        </article>

        {post.article && <ArticleView postId={post.id} />}
      </>
    }
    commentsTitle="Respuestas"
    comments={<Replies post={post} />}
    moreTitle={post.author ? `Más de @${post.author.username}` : undefined}
    more={post.author && <AuthorPosts post={post} username={post.author.username} />}
  />
)

type ReplySort = 'relevance' | 'recent' | 'likes'
const REPLY_SORTS: Tab<ReplySort>[] = [
  { id: 'relevance', label: 'Relevantes' },
  { id: 'recent', label: 'Recientes' },
  { id: 'likes', label: 'Más gustadas' },
]

// With the account, all of them, page by page and in the order chosen (as x.com's «Relevantes /
// Recientes / Más gustados»); without, the few X shows.
const Replies = ({ post }: { post: XPostPageData }) => {
  const connected = useConnected('x')
  const [sort, setSort] = useTab(REPLY_SORTS, 'orden')
  const all = useApi<XPostReplies>(connected ? xApi.postReplies(post.id, sort) : null)
  if (connected == null) return null
  if (connected)
    return (
      <>
        <div className="chips replies-sort" role="tablist" aria-label="Orden de las respuestas">
          {REPLY_SORTS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={sort === item.id}
              className={sort === item.id ? 'chip active' : 'chip'}
              onClick={() => setSort(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <Async state={all} rows={3}>
          {(data) => (
            <PagedPostList
              key={sort}
              initial={data.posts}
              cursor={data.next_cursor}
              pathFor={(cursor) => xApi.postReplies(post.id, sort, cursor)}
              empty="No hay respuestas visibles."
              context={post.id}
            />
          )}
        </Async>
      </>
    )
  return (
    <>
      <PostList posts={post.reply_list} empty="X no muestra respuestas sin sesión." context={post.id} />
      {post.replies > post.reply_list.length && (
        <p className="hint-inline muted">
          Sin sesión, X muestra {post.reply_list.length} de {formatFullCount(post.replies)} respuestas.
        </p>
      )}
    </>
  )
}

export const XPostPage = () => {
  const { id = '' } = useParams()
  const post = useApi<XPostPageData>(xApi.post(id))
  useRecordVisit(
    NETWORK,
    post.status === 'success'
      ? {
          kind: 'post',
          key: post.data.id,
          label: post.data.author ? `@${post.data.author.username}` : post.data.id,
          sublabel: post.data.text ? post.data.text.slice(0, 90) : undefined,
          image: post.data.author?.avatar_url,
          path: `/x/status/${post.data.id}`,
        }
      : null,
  )

  return (
    <>
      <Async
        state={post}
        rows={2}
        notFound={
          <div className="error-state" role="status">
            <strong>No encontrado</strong>
            <span>X no tiene un post público con el ID {id}: puede que se haya borrado o sea de una cuenta protegida.</span>
          </div>
        }
      >
        {(data) => <PostView post={data} />}
      </Async>
      <JsonLinks paths={[xApi.post(id)]} />
    </>
  )
}
