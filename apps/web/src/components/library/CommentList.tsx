import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { CommentLoader, CommentPage, FeedComment, FeedReaction } from '../../lib/feed'
import { formatCount, formatFullCount, formatRelative } from '../../lib/format'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { LoadMore } from '../LoadMore'
import { MediaGallery } from '../MediaGallery'
import { RichText } from '../RichText'
import { profilePath, textLinksOf } from './accounts'
import { t } from '../../lib/i18n'
import { errorMessage } from '../../lib/errors'

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'done'; data: CommentPage }

// Emoji reactions with how many gave each (Telegram's, in place of likes).
export const Reactions = ({ reactions }: { reactions: FeedReaction[] }) => (
  <span className="post-reactions">
    {reactions.map((reaction, index) => (
      <span key={index} className="post-reaction" title={reaction.count != null ? formatFullCount(reaction.count) : undefined}>
        {reaction.emoji} {reaction.count != null ? formatCount(reaction.count) : ''}
      </span>
    ))}
  </span>
)

// Its author: their profile here, or outside when only the network has it.
const AuthorLink = ({ comment, path, children }: { comment: FeedComment; path: string | null; children: ReactNode }) =>
  path ? (
    <Link to={path} className="account-link">
      {children}
    </Link>
  ) : comment.url ? (
    <a href={comment.url} target="_blank" rel="noreferrer noopener" className="account-link">
      {children}
    </a>
  ) : (
    <span>{children}</span>
  )

// A comment's replies, opened under it in one level (not a staircase): those that answer another
// reply say to whom.
const Replies = ({ comment, network }: { comment: FeedComment; network: string }) => {
  const [state, setState] = useState<
    { status: 'closed' } | { status: 'loading' } | { status: 'error'; message: string } | { status: 'open'; page: CommentPage }
  >({
    status: 'closed',
  })
  const load = async (next?: CommentPage['next']) => {
    const loader = next ?? comment.loadReplies
    if (!loader) return
    const before = state.status === 'open' ? state.page.comments : []
    setState({ status: 'loading' })
    try {
      const page = await loader(new AbortController().signal)
      const known = new Set(before.map((reply) => reply.id))
      setState({ status: 'open', page: { ...page, comments: [...before, ...page.comments.filter((reply) => !known.has(reply.id))] } })
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) })
    }
  }
  const count = comment.replies ?? 0
  if (state.status === 'closed')
    return (
      <button type="button" className="comment-replies-toggle" onClick={() => void load()}>
        {t('comments.showReplies', { count, formatted: formatCount(count) })}
      </button>
    )
  if (state.status === 'loading') return <p className="muted comment-replies-note">{t('comments.loadingReplies')}</p>
  if (state.status === 'error') return <p className="error-text comment-replies-note">{t('comments.failed', { error: state.message })}</p>
  const { comments, next } = state.page
  return (
    <div className="comment-replies">
      <ul className="feed-comments">
        {comments.map((reply) => (
          <Comment key={reply.id} comment={reply} network={network} />
        ))}
      </ul>
      <div className="comment-replies-actions">
        {next && (
          <button type="button" className="comment-replies-toggle" onClick={() => void load(next)}>
            {t('comments.moreReplies')}
          </button>
        )}
        <button type="button" className="comment-replies-toggle" onClick={() => setState({ status: 'closed' })}>
          {t('comments.hideReplies')}
        </button>
      </div>
    </div>
  )
}

// How many replies it has when they aren't loaded here, and whether the post's author liked it.
const metaOf = (comment: FeedComment) =>
  [
    comment.replies && !comment.loadReplies
      ? t('comments.replyCount', { count: comment.replies, formatted: formatCount(comment.replies) })
      : null,
    comment.likedByAuthor ? t('comments.likedByAuthor') : null,
  ].filter(Boolean)

// Its reactions, else its likes (none: nothing).
const Appreciation = ({ comment }: { comment: FeedComment }) => {
  if (comment.reactions?.length) return <Reactions reactions={comment.reactions} />
  if (!comment.likes) return null
  return (
    <>
      <Icon name="heart" size={12} /> {formatCount(comment.likes)}
    </>
  )
}

const CommentFooter = ({ comment }: { comment: FeedComment }) => {
  const meta = metaOf(comment)
  const appreciated = Boolean(comment.reactions?.length) || Boolean(comment.likes && comment.likes > 0)
  if (!appreciated && !meta.length) return null
  return (
    <small className="muted feed-comment-likes">
      <Appreciation comment={comment} />
      {meta.length > 0 && ` ${appreciated ? '· ' : ''}${meta.join(' · ')}`}
    </small>
  )
}

const CommentHead = ({ comment, path }: { comment: FeedComment; path: string | null }) => (
  <>
    <p className="feed-comment-head">
      <AuthorLink comment={comment} path={path}>
        <strong>{comment.author.name}</strong>
      </AuthorLink>
      {comment.author.verified && <VerifiedBadge />}
      {comment.created_at && <span className="muted">· {formatRelative(comment.created_at)}</span>}
    </p>
    {comment.replyTo && (
      <p className="muted comment-reply-to">
        <Icon name="reply" size={12} /> {t('comments.replyingTo', { handle: comment.replyTo })}
      </p>
    )}
  </>
)

const Comment = ({ comment, network }: { comment: FeedComment; network: string }) => {
  const path = profilePath(network, comment.author.handle)
  return (
    <li className="feed-comment">
      <AuthorLink comment={comment} path={path}>
        <Avatar src={comment.author.avatar} name={comment.author.name} size={30} />
      </AuthorLink>
      <div>
        <CommentHead comment={comment} path={path} />
        {comment.text && <RichText text={comment.text} links={textLinksOf(network)} />}
        {comment.image && <img className="comment-gif" src={comment.image} alt="GIF" loading="lazy" />}
        {comment.media && comment.media.length > 0 && <MediaGallery media={comment.media} />}
        <CommentFooter comment={comment} />
        {comment.loadReplies && Boolean(comment.replies) && <Replies comment={comment} network={network} />}
      </div>
    </li>
  )
}

// A post's comments, of any network: the first page, then the next ones as the end comes
// near. `paced`: only after the user scrolls (in the post page's own scrolling column).
// Loaded once: give it a new `key` for another list.
export const CommentList = ({ load, network, paced = false }: { load: CommentLoader; network: string; paced?: boolean }) => {
  const [state, setState] = useState<Load>({ status: 'loading' })
  const [more, setMore] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null })
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => setState({ status: 'done', data: Array.isArray(data) ? { comments: data } : data }))
      .catch((error: unknown) => !controller.signal.aborted && setState({ status: 'error', message: errorMessage(error) }))
    return () => controller.abort()
    // A new function for the same list (a parent's render) loads nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (state.status === 'loading') return <p className="muted feed-comments-note">{t('comments.loading')}</p>
  if (state.status === 'error') return <p className="error-text feed-comments-note">{t('comments.failed', { error: state.message })}</p>
  const { comments, next, note, total } = state.data
  if (!comments.length) return <p className="muted feed-comments-note">{note ?? t('comments.none')}</p>

  const loadMore = async () => {
    if (!next || more.loading) return
    setMore({ loading: true, error: null })
    try {
      const page = await next(new AbortController().signal)
      setState((current) => {
        if (current.status !== 'done') return current
        const known = new Set(current.data.comments.map((comment) => comment.id))
        const added = page.comments.filter((comment) => !known.has(comment.id))
        return {
          status: 'done',
          data: { ...current.data, comments: [...current.data.comments, ...added], next: added.length ? page.next : undefined },
        }
      })
      setMore({ loading: false, error: null })
    } catch (error) {
      setMore({ loading: false, error: errorMessage(error) })
    }
  }

  return (
    <>
      {total != null && total > comments.length && !next && (
        <p className="muted feed-comments-note">{t('comments.lastOf', { total: formatFullCount(total), count: comments.length })}</p>
      )}
      <ul className="feed-comments">
        {comments.map((comment) => (
          <Comment key={comment.id} comment={comment} network={network} />
        ))}
        {next && (
          <li className="feed-comments-more">
            <LoadMore
              hasMore
              loading={more.loading}
              error={more.error}
              onLoad={() => void loadMore()}
              onlyAfterScroll={paced}
              label={t('comments.loadingMore')}
            />
          </li>
        )}
      </ul>
    </>
  )
}
