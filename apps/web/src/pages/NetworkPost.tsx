import { isPhoneShaped } from '../lib/media'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { CommentList, Reactions } from '../components/library/CommentList'
import { FeedPost } from '../components/library/FeedPost'
import { PagedEntries } from '../components/library/PagedEntries'
import { Attachments, LinkPreview, Poll } from '../components/library/PostExtras'
import { MediaGallery } from '../components/MediaGallery'
import { NotFound } from '../components/NotFound'
import { PostLayout } from '../components/PostLayout'
import { RichText } from '../components/RichText'
import { Async } from '../components/States'
import { useApi } from '../lib/api'
import { nestReplies, type FeedEntry } from '../lib/feed'
import { formatCount, formatDate, formatFullCount, formatRelative } from '../lib/format'
import { useRecordVisit, type LibraryItem } from '../lib/library'
import type { Network } from '../networks'
import type { PostDetails, PostMore, PostReplies, PostView } from '../networks/types'
import { t } from '../lib/i18n'

const libraryItem = (view: PostView): Omit<LibraryItem, 'at'> => ({
  kind: 'post',
  key: view.key,
  label: view.entry.author.handle ? `@${view.entry.author.handle}` : view.entry.author.name,
  sublabel: view.entry.text ? view.entry.text.slice(0, 90) : undefined,
  image: view.entry.author.avatar ?? view.entry.cover ?? undefined,
  path: view.entry.path,
})

const profileOf = (network: Network, handle: string | null) => (handle ? network.textLinks.mention(handle) : null)

// Where it was, its sound, its topics, who is in it… (whatever the network gives).
const Details = ({ network, details }: { network: Network; details: PostDetails }) => (
  <>
    {details.place && (
      <p className="muted">📍 {details.place.to ? <Link to={details.place.to}>{details.place.label}</Link> : details.place.label}</p>
    )}
    {details.audio && (
      <p className="post-audio">
        ♫ {details.audio.title}
        {details.audio.artist && <span className="muted"> · {details.audio.artist}</span>}
      </p>
    )}
    {details.facts && details.facts.length > 0 && (
      <p className="profile-stats muted">
        {details.facts.map((fact) => (
          <span key={fact}>{fact}</span>
        ))}
      </p>
    )}
    {details.chips && details.chips.length > 0 && (
      <ul className="chips" aria-label={t('postPage.topics')}>
        {details.chips.map((chip) => (
          <li key={chip.to}>
            <Link to={chip.to} className="chip">
              {chip.label}
            </Link>
          </li>
        ))}
      </ul>
    )}
    {details.people?.map(
      (group) =>
        group.people.length > 0 && (
          <div key={group.label} className="people-chips">
            <span className="muted">{group.label}</span>
            <ul className="chips">
              {group.people.map((person) => {
                const path = profileOf(network, person.handle)
                const content = (
                  <>
                    <Avatar src={person.avatar} name={person.name} size={20} />
                    {person.handle ?? person.name}
                    {person.verified && <VerifiedBadge />}
                  </>
                )
                return (
                  <li key={person.handle ?? person.name}>
                    {path ? (
                      <Link to={path} className="chip chip-person" title={person.name}>
                        {content}
                      </Link>
                    ) : (
                      <span className="chip chip-person">{content}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ),
    )}
    {details.files && details.files.length > 0 && (
      <p className="profile-stats">
        <span className="muted">{t('postPage.subtitles')}</span>
        {details.files.map((file) => (
          <a key={file.href} href={file.href} target="_blank" rel="noreferrer noopener" className="profile-link">
            {file.label}
          </a>
        ))}
      </p>
    )}
  </>
)

// Its counts, in words.
const Metrics = ({ entry }: { entry: FeedEntry }) => (
  <p className="post-metrics">
    {entry.reactions?.length ? (
      <Reactions reactions={entry.reactions} />
    ) : (
      entry.likes != null && (
        <span title={`${formatFullCount(entry.likes)} me gusta`}>
          <Icon name="heart" size={16} /> {formatCount(entry.likes)}
        </span>
      )
    )}
    {entry.replies != null && (
      <span title={`${formatFullCount(entry.replies)} comentarios`}>
        <Icon name="reply" size={16} /> {formatCount(entry.replies)}
      </span>
    )}
    {entry.extra
      ?.filter((count) => count.value)
      .map((count) => (
        <span key={count.label} title={`${formatFullCount(count.value!)} ${count.label}`}>
          <Icon name={count.icon} size={16} /> {formatCount(count.value!)}
        </span>
      ))}
    {entry.views != null && <span className="muted">{t('postPage.views', { count: formatFullCount(entry.views) })}</span>}
  </p>
)

// A media network's post: its photos or video big, then who, its counts and its caption.
// An upright video or photo's description (a reel, a TikTok): beside it, above its comments.
const MediaIntro = ({ network, view }: { network: Network; view: PostView }) => {
  const { entry, details = {} } = view
  const authorPath = profileOf(network, entry.author.handle)
  const author = (
    <>
      <Avatar src={entry.author.avatar} name={entry.author.name} size={40} />
      <span className="media-intro-who">
        <strong>
          {entry.author.name}
          {entry.author.verified && <VerifiedBadge />}
        </strong>
        <span className="muted">
          {entry.author.handle && entry.author.handle !== entry.author.name && `@${entry.author.handle} · `}
          {entry.created_at && (
            <time dateTime={entry.created_at} title={formatDate(entry.created_at)}>
              {formatRelative(entry.created_at)}
            </time>
          )}
        </span>
      </span>
    </>
  )
  return (
    <div className="media-intro">
      <header className="post-header">
        {authorPath ? (
          <Link to={authorPath} className="post-author">
            {author}
          </Link>
        ) : (
          <span className="post-author">{author}</span>
        )}
        {details.url && (
          <a
            href={details.url}
            target="_blank"
            rel="noreferrer noopener"
            className="icon-button"
            aria-label={t('postPage.viewOn', { network: network.name })}
          >
            <Icon name="external" size={16} />
          </a>
        )}
      </header>
      {entry.text && <RichText text={entry.text} links={network.textLinks} />}
      {entry.link && <LinkPreview link={entry.link} />}
      {entry.poll && <Poll poll={entry.poll} />}
      <Attachments entry={entry} />
      <Details network={network} details={details} />
      <Metrics entry={entry} />
    </div>
  )
}

// An upright video or photo on its own on the left (its description goes with the comments).
const TallMedia = ({ network, entry }: { network: Network; entry: FeedEntry }) => (
  <div className="tall-media">
    <MediaGallery
      media={entry.media}
      name={`${network.id}-${entry.author.handle ?? 'post'}-${entry.id}`}
      aside={<FeedPost entry={entry} aside />}
    />
  </div>
)

// The posts it answers (when they come from another endpoint), loaded after it.
const useParents = (network: Network, data: unknown, given: FeedEntry[] | undefined) => {
  const load = network.post.loadParents
  const [parents, setParents] = useState<FeedEntry[]>([])
  useEffect(() => {
    if (given || !load) return
    const controller = new AbortController()
    // They are context: the post shows on its own until (and unless) they come.
    load(data)(controller.signal)
      .then(setParents)
      .catch(() => {})
    return () => controller.abort()
  }, [given, load, data])
  return given ?? parents
}

// A post as a card, like in the lists (any network): the conversation above it when it answers
// one, joined by a line, and it highlighted.
const CardPost = ({ network, view, data }: { network: Network; view: PostView; data: unknown }) => {
  const parents = useParents(network, data, view.parents)
  const { entry, details } = view
  // With the conversation above it, its column goes down to it (the conversation stays a scroll up).
  const thread = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = thread.current?.closest<HTMLElement>('.post-layout-main')
    const post = thread.current?.querySelector<HTMLElement>('.feed-post.highlight')
    if (!box || !post || box.scrollHeight <= box.clientHeight) return
    box.scrollTop = post.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 8
  }, [parents.length])
  return (
    <div ref={thread} className="post-thread">
      {parents.map((parent) => (
        <FeedPost key={parent.id} entry={parent} comments={false} />
      ))}
      {/* The conversation is above it: not again inside it. */}
      <FeedPost entry={parents.length ? { ...entry, replyTo: null } : entry} comments={false} highlight={parents.length > 0} />
      <p className="muted post-detail-meta">
        {entry.created_at && formatDate(entry.created_at)}
        {entry.views != null && ` · ${t('postPage.views', { count: formatFullCount(entry.views) })}`}
        {details?.url && (
          <>
            {' · '}
            <a href={details.url} target="_blank" rel="noreferrer noopener">
              {t('postPage.viewOn', { network: network.name })}
            </a>
          </>
        )}
      </p>
      {details && <Details network={network} details={{ ...details, url: undefined }} />}
    </div>
  )
}

// Its replies (as posts) or comments, with the order to choose when there is one.
const Replies = ({ network, replies }: { network: Network; replies: PostReplies }) => (
  <>
    {replies.sorts && (
      <div className="chips replies-sort" role="tablist" aria-label={t('postPage.sort')}>
        {replies.sorts.tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={replies.sorts!.current === item.id}
            className={replies.sorts!.current === item.id ? 'chip active' : 'chip'}
            onClick={() => replies.sorts!.select(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    )}
    {!replies.load ? (
      replies.empty && <p className="empty">{replies.empty}</p>
    ) : 'posts' in replies.load ? (
      <PagedEntries
        id={replies.key}
        load={replies.load.posts}
        layout="list"
        empty={replies.empty ?? t('postPage.noReplies')}
        arrange={nestReplies}
      />
    ) : (
      <CommentList key={replies.key} load={replies.load.comments} network={network.id} paced />
    )}
    {replies.note && <p className="hint-inline muted">{replies.note}</p>}
  </>
)

const More = ({ network, more, hide }: { network: Network; more: PostMore; hide: string }) => (
  <PagedEntries
    id={more.path}
    load={more.load}
    layout={network.type === 'media' ? 'grid' : 'list'}
    shape={network.grid}
    empty={more.empty}
    hide={hide}
    paced={network.type === 'media'}
  />
)

const noReplies = (): PostReplies | null => null

const PostContent = ({ network, data, view }: { network: Network; data: unknown; view: PostView }) => {
  const { useReplies, more, Extra } = network.post
  const replies = (useReplies ?? noReplies)(data) ?? {
    key: view.entry.id,
    load: view.entry.loadComments ? { comments: view.entry.loadComments } : null,
    empty: t('postPage.noComments'),
  }
  const sections = more?.(data) ?? []
  const tall = isPhoneShaped(view.entry.media)
  return (
    <PostLayout
      post={
        <>
          {tall ? <TallMedia network={network} entry={view.entry} /> : <CardPost network={network} view={view} data={data} />}
          {Extra && <Extra post={data} />}
        </>
      }
      intro={tall && <MediaIntro network={network} view={view} />}
      commentsTitle={replies.title ?? (replies.load && 'posts' in replies.load ? t('postPage.replies') : t('common.comments'))}
      comments={<Replies network={network} replies={replies} />}
      moreTitle={sections[0]?.title}
      more={
        sections.length > 0 && (
          <>
            {sections.map((section, index) => (
              <div key={section.path}>
                {index > 0 && <h2 className="section-title">{section.title}</h2>}
                <More network={network} more={section} hide={view.entry.id} />
              </div>
            ))}
          </>
        )
      }
    />
  )
}

// A post of any network: it (in the shape of its network's type), its replies or comments
// beside it and more posts under them (see NetworkDefinition.post).
export const NetworkPostPage = ({ network }: { network: Network }) => {
  const params = useParams()
  const path = network.post.path(params)
  const post = useApi<unknown>(path)
  // Once per answer: its loaders (comments, parents) keep their identity across renders.
  const data = post.status === 'success' ? post.data : null
  const view = useMemo(() => (data === null ? null : network.post.view(data)), [network, data])
  useRecordVisit(network.id, view ? libraryItem(view) : null)

  if (!path) return <NotFound />

  return (
    <>
      <Async
        state={post}
        rows={2}
        notFound={
          <div className="error-state" role="status">
            <strong>{t('postPage.notFound')}</strong>
            <span>{network.post.notFound}</span>
          </div>
        }
      >
        {(data) => view && <PostContent key={path} network={network} data={data} view={view} />}
      </Async>
      <JsonLinks paths={[path, ...(network.post.paths?.(params) ?? [])]} />
    </>
  )
}
