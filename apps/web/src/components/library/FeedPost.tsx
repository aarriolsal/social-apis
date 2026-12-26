import { isPhoneShaped } from '../../lib/media'
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import type { FeedDetail, FeedEntry, GalleryItem } from '../../lib/feed'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../../lib/format'
import { networkById } from '../../networks/registry'
import { Avatar, VerifiedBadge } from '../Avatar'
import { Icon } from '../Icons'
import { MediaGallery } from '../MediaGallery'
import { NetworkMark } from '../NetworkMark'
import { RichText } from '../RichText'
import { profilePath, textLinksOf } from './accounts'
import { CommentList, Reactions } from './CommentList'
import { Attachments, EmbeddedPost, LinkPreview, Poll, ReplyParent, ThreadReplies } from './PostExtras'
import { useOpenOnClick } from '../../lib/openOnClick'
import { t } from '../../lib/i18n'

type Load<T> = { status: 'idle' } | { status: 'loading' } | { status: 'error'; message: string } | { status: 'done'; data: T }

// Runs `load` once the element is near the screen (what has to be fetched first).
const useWhenVisible = (load: ((signal: AbortSignal) => Promise<FeedDetail>) | undefined) => {
  const ref = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<Load<FeedDetail>>({ status: 'idle' })
  useEffect(() => {
    const node = ref.current
    if (!load || !node) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        setState({ status: 'loading' })
        load(controller.signal)
          .then((data) => setState({ status: 'done', data }))
          .catch((error: unknown) => {
            if (!controller.signal.aborted) setState({ status: 'error', message: String(error) })
          })
      },
      { rootMargin: '600px' },
    )
    observer.observe(node)
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [load])
  return [ref, state] as const
}

// The avatar or name of an account, opening its profile when there is one.
const AccountLink = ({ path, children, className }: { path: string | null; children: ReactNode; className?: string }) =>
  path ? (
    <Link to={path} className={className ? `account-link ${className}` : 'account-link'}>
      {children}
    </Link>
  ) : (
    <span className={className}>{children}</span>
  )

// The notes above it: pinned, forwarded from someone, or reposted by someone.
const PostNotes = ({ entry }: { entry: FeedEntry }) => (
  <>
    {entry.pinned && (
      <p className="feed-post-repost repost-note">
        <Icon name="pin" size={15} /> {t('entries.pinned')}
      </p>
    )}
    {entry.forwardedFrom && (
      <p className="feed-post-repost repost-note">
        <Icon name="repost" size={15} /> {t('post.forwardedFrom')}{' '}
        <AccountLink path={entry.forwardedFrom.path}>{entry.forwardedFrom.name}</AccountLink>
      </p>
    )}
    {entry.repostedBy && (
      <p className="feed-post-repost repost-note">
        <Icon name="repost" size={15} />
        <AccountLink path={profilePath(entry.network, entry.repostedBy)}>@{entry.repostedBy}</AccountLink> {t('post.reposted')}
      </p>
    )}
  </>
)

// When and how it is: its date, edited, new since last seen, deleted.
const PostWhen = ({ entry }: { entry: FeedEntry }) => (
  <span className="muted">
    {entry.author.handle && entry.author.handle !== entry.author.name ? `@${entry.author.handle} · ` : ''}
    {entry.created_at && (
      <time dateTime={entry.created_at} title={formatDate(entry.created_at)}>
        {formatRelative(entry.created_at)}
      </time>
    )}
    {entry.edited && t('post.edited')}
    {entry.isNew && <small className="new-badge">{t('post.new')}</small>}
    {entry.deletedAt && (
      <small className="account-badge danger" title={t('post.deletedHint', { date: formatDate(entry.deletedAt) })}>
        {t('post.deleted')}
      </small>
    )}
  </span>
)

// Who published it and when, and its network's mark (which opens it).
const PostHead = ({ entry }: { entry: FeedEntry }) => {
  const network = networkById(entry.network)
  const authorPath = profilePath(entry.network, entry.author.handle)
  return (
    <header className="feed-post-head">
      <AccountLink path={authorPath}>
        <Avatar src={entry.author.avatar} name={entry.author.name} size={42} />
      </AccountLink>
      <div className="feed-post-who">
        <AccountLink path={authorPath} className="feed-post-name">
          <strong>{entry.author.name}</strong>
          {entry.author.verified && <VerifiedBadge />}
        </AccountLink>
        <PostWhen entry={entry} />
      </div>
      {network && (
        <Link to={entry.path} className="feed-post-open" title={t('post.openIn', { network: network.name })}>
          <NetworkMark network={network} size={22} />
        </Link>
      )}
    </header>
  )
}

// Its photos and videos (the viewer shows the post beside them), else its cover, else its
// link's preview.
const PostMedia = ({ entry, media }: { entry: FeedEntry; media: GalleryItem[] | null }) => {
  if (media)
    return (
      <MediaGallery
        media={media}
        name={`${entry.network}-${entry.author.handle ?? 'post'}-${entry.id}`}
        aside={<FeedPost entry={entry} aside />}
      />
    )
  if (entry.cover)
    return (
      <Link to={entry.path} className="feed-post-cover">
        <img src={entry.cover} alt="" loading="lazy" referrerPolicy="no-referrer" />
      </Link>
    )
  return entry.link ? <LinkPreview link={entry.link} /> : null
}

// What goes under its text: its link (when the media took the place), a poll, attachments,
// the post it quotes, the conversation under it and a note of the network's.
const PostParts = ({ entry, media, aside }: { entry: FeedEntry; media: GalleryItem[] | null; aside: boolean }) => (
  <>
    {entry.link && media && !aside && <LinkPreview link={entry.link} />}
    {entry.poll && <Poll poll={entry.poll} />}
    {!aside && <Attachments entry={entry} />}
    {entry.quoted && !aside && <EmbeddedPost entry={entry.quoted} />}
    {!aside && <ThreadReplies entry={entry} />}
    {entry.notice && <p className="hint-inline muted">{entry.notice}</p>}
  </>
)

// Its reactions (or likes), its comments (a button that opens them, when they can be loaded),
// the network's other counts and its views.
const PostActions = ({ entry, open, onToggle }: { entry: FeedEntry; open: boolean; onToggle?: () => void }) => (
  <footer className="feed-post-actions">
    {entry.reactions?.length ? (
      <Reactions reactions={entry.reactions} />
    ) : (
      entry.likes != null && (
        <span title={t('post.likes')}>
          <Icon name="heart" size={18} /> {formatCount(entry.likes)}
        </span>
      )
    )}
    {onToggle ? (
      <button
        type="button"
        className={open ? 'feed-action active' : 'feed-action'}
        onClick={onToggle}
        aria-expanded={open}
        title={open ? t('comments.hide') : t('comments.show')}
      >
        <Icon name="reply" size={18} /> {entry.replies != null ? formatCount(entry.replies) : t('common.comments')}
      </button>
    ) : (
      entry.replies != null && (
        <span title={t('common.comments')}>
          <Icon name="reply" size={18} /> {formatCount(entry.replies)}
        </span>
      )
    )}
    {entry.extra?.map(({ label, icon, value }) =>
      value ? (
        <span key={label} title={`${formatFullCount(value)} ${label}`}>
          <Icon name={icon} size={18} /> {formatCount(value)}
        </span>
      ) : null,
    )}
    {entry.views != null && <span className="muted">{t('post.views', { count: formatCount(entry.views) })}</span>}
  </footer>
)

// Its text, media and the rest. A phone-shaped video or photo goes beside the text, not a
// screen above it. `mediaRef`: where its details start loading once near the screen.
const PostBody = ({
  entry,
  media,
  aside,
  mediaRef,
}: {
  entry: FeedEntry
  media: GalleryItem[] | null
  aside: boolean
  mediaRef: RefObject<HTMLDivElement | null>
}) => {
  const text = entry.text && <RichText text={entry.text} links={textLinksOf(entry.network)} />
  const mediaBox = (
    <div ref={mediaRef} className="feed-post-media" hidden={aside}>
      {aside ? null : <PostMedia entry={entry} media={media} />}
    </div>
  )
  const parts = <PostParts entry={entry} media={media} aside={aside} />
  if (!aside && media != null && isPhoneShaped(media))
    return (
      <div className="feed-post-split">
        {mediaBox}
        <div className="feed-post-side">
          {text}
          {parts}
        </div>
      </div>
    )
  return (
    <>
      {text}
      {mediaBox}
      {parts}
    </>
  )
}

// What the post itself added (only what it knows: an empty list or null keeps what there was).
const withDetail = (given: FeedEntry, detail: FeedDetail) => ({
  entry: {
    ...given,
    likes: given.likes ?? detail.likes ?? null,
    replies: given.replies ?? detail.replies ?? null,
    views: given.views ?? detail.views ?? null,
    created_at: given.created_at ?? detail.created_at ?? null,
  },
  media: given.media.length ? given.media : detail.media?.length ? detail.media : null,
})

// A post of any network, as a social network shows it: whole text and media; its comments
// only when asked for. `aside`: beside its photo or video in the viewer (no media, and its
// comments open). `comments`: false on its own page (they are beside it there).
// `highlight`: the post of the page, under the ones it answers.
export const FeedPost = ({
  entry: given,
  aside = false,
  comments = true,
  highlight = false,
}: {
  entry: FeedEntry
  aside?: boolean
  comments?: boolean
  highlight?: boolean
}) => {
  const network = networkById(given.network)
  const [open, setOpen] = useState(aside)
  const [mediaRef, loaded] = useWhenVisible(given.loadDetail)
  const { entry, media } = withDetail(given, loaded.status === 'done' ? loaded.data : {})
  const opens = useOpenOnClick(entry.path)
  const canComment = Boolean(entry.loadComments && comments)

  return (
    <article
      className={`feed-post ${highlight ? 'highlight' : ''} ${opens.className}`}
      // Its network's colour, for the light tint that tells networks apart in a mixed list.
      style={network ? { '--post-network': network.color } : undefined}
      onClick={opens.onClick}
      onAuxClick={opens.onAuxClick}
    >
      <PostNotes entry={entry} />
      <PostHead entry={entry} />
      {entry.replyTo && !aside && <ReplyParent replyTo={entry.replyTo} />}
      <PostBody entry={entry} media={media} aside={aside} mediaRef={mediaRef} />
      <PostActions entry={entry} open={open} onToggle={canComment ? () => setOpen((value) => !value) : undefined} />
      {open && canComment && entry.loadComments && <CommentList load={entry.loadComments} network={entry.network} />}
    </article>
  )
}
