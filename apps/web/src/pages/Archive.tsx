import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { ContentSearch, ContentStats, ProfileSearch, StoredPost, StoredProfile, TopHashtags } from '@social-apis/db/api-types'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Icon, type IconName } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { LoadMore } from '../components/LoadMore'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { apiGet, useApi } from '../lib/api'
import { archiveApi, storedEntry } from '../lib/archive'
import { formatCount } from '../lib/format'
import { networkById } from '../networks'

type Update = (changes: Record<string, string | null>) => void

const SHORT_DATE = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' })
// Enough for a glance; the rest come up by searching.
const CLOUD_SIZE = 28

const Figure = ({ icon, value, label }: { icon: IconName; value: ReactNode; label: string }) => (
  <li className="archive-figure">
    <span className="archive-figure-icon">
      <Icon name={icon} size={20} />
    </span>
    <strong>{value}</strong>
    <span>{label}</span>
  </li>
)

// The totals, then one card per network (its share of the posts); a card filters by it.
const Overview = ({ network, onNetwork }: { network: string | null; onNetwork: (id: string | null) => void }) => {
  const stats = useApi<ContentStats>(archiveApi.stats())
  if (stats.status !== 'success') return <div className="archive-overview skeleton-block" />
  const data = stats.data
  const top = Math.max(1, ...data.networks.map((item) => item.posts))
  const byPosts = [...data.networks].sort((a, b) => b.posts - a.posts)

  return (
    <>
      <ul className="archive-figures">
        <Figure icon="layers" value={formatCount(data.posts)} label="publicaciones" />
        <Figure icon="user" value={formatCount(data.profiles)} label="perfiles" />
        <Figure icon="hash" value={formatCount(data.hashtags)} label="hashtags" />
        {data.oldest && <Figure icon="calendar" value={SHORT_DATE.format(new Date(data.oldest))} label="desde" />}
      </ul>

      <div className="archive-networks" role="tablist" aria-label="Red">
        <button
          type="button"
          role="tab"
          aria-selected={!network}
          className={!network ? 'archive-network active' : 'archive-network'}
          onClick={() => onNetwork(null)}
        >
          <span className="archive-network-head">
            <span className="archive-network-all">
              <Icon name="layers" size={16} />
            </span>
            Todas
          </span>
          <strong>{formatCount(data.posts)}</strong>
          <span className="archive-network-bar">
            <span style={{ width: '100%' }} />
          </span>
        </button>
        {byPosts.map((item) => {
          const info = networkById(item.network)
          if (!info) return null
          return (
            <button
              key={item.network}
              type="button"
              role="tab"
              aria-selected={network === item.network}
              className={network === item.network ? 'archive-network active' : 'archive-network'}
              style={{ '--network': info.color } as CSSProperties}
              onClick={() => onNetwork(network === item.network ? null : item.network)}
            >
              <span className="archive-network-head">
                <NetworkMark network={info} size={20} />
                {info.name}
              </span>
              <strong>{formatCount(item.posts)}</strong>
              <span className="archive-network-bar">
                <span style={{ width: `${(item.posts / top) * 100}%` }} />
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}

const Filters = ({ params, update }: { params: URLSearchParams; update: Update }) => {
  const sort = params.get('sort') ?? 'date'
  const media = params.get('media') === '1'
  const author = params.get('author')
  return (
    <div className="archive-filters">
      <div className="segmented" role="tablist" aria-label="Orden">
        {(
          [
            ['date', 'Recientes'],
            ['relevance', 'Relevantes'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={sort === id}
            className={sort === id ? 'active' : undefined}
            onClick={() => update({ sort: id === 'date' ? null : id })}
          >
            {label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={media ? 'filter-pill active' : 'filter-pill'}
        aria-pressed={media}
        onClick={() => update({ media: media ? null : '1' })}
      >
        <Icon name="image" size={16} /> Con fotos o vídeos
      </button>
      <label className={params.get('from') ? 'filter-pill active' : 'filter-pill'}>
        <Icon name="calendar" size={16} /> Desde
        <input type="date" value={params.get('from') ?? ''} onChange={(event) => update({ from: event.target.value || null })} />
      </label>
      <label className={params.get('to') ? 'filter-pill active' : 'filter-pill'}>
        <Icon name="calendar" size={16} /> Hasta
        <input type="date" value={params.get('to') ?? ''} onChange={(event) => update({ to: event.target.value || null })} />
      </label>
      {author && (
        <button type="button" className="filter-pill active" onClick={() => update({ author: null })} title="Quitar">
          @{author} <Icon name="close" size={14} />
        </button>
      )}
    </div>
  )
}

// The most used hashtags, sized by how much.
const HashtagCloud = ({ onPick }: { onPick: (tag: string) => void }) => {
  const tags = useApi<TopHashtags>(archiveApi.hashtags())
  if (tags.status !== 'success' || !tags.data.hashtags.length) return null
  const shown = tags.data.hashtags.slice(0, CLOUD_SIZE)
  const counts = shown.map((tag) => tag.posts)
  const min = Math.min(...counts)
  const span = Math.max(...counts) - min || 1
  return (
    <section className="archive-block">
      <h2 className="archive-block-title">
        <Icon name="hash" size={18} /> Hashtags
      </h2>
      <ul className="hashtag-cloud">
        {shown.map((tag) => {
          const weight = (tag.posts - min) / span
          return (
            <li key={tag.tag}>
              <button
                type="button"
                onClick={() => onPick(`#${tag.tag}`)}
                style={{ '--weight': weight.toFixed(2) } as CSSProperties}
                title={`${tag.posts} publicaciones`}
              >
                #{tag.tag}
                <small>{formatCount(tag.posts)}</small>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export const ProfileChip = ({ profile }: { profile: StoredProfile }) => {
  const network = networkById(profile.network)
  return (
    <Link
      to={`/archivo/${profile.network}/${encodeURIComponent(profile.username)}`}
      className="archive-profile"
      style={{ '--network': network?.color } as CSSProperties}
    >
      <Avatar src={profile.avatar_url} name={profile.username} size={44} />
      <span className="archive-profile-text">
        <strong>
          {profile.name || profile.username}
          {profile.verified && <VerifiedBadge />}
        </strong>
        <small className="muted">@{profile.username}</small>
        <small className="archive-profile-figures">
          {profile.followers != null && <span>{formatCount(profile.followers)} seguidores</span>}
          <span>{profile.posts_kept} guardadas</span>
        </small>
      </span>
      {network && <NetworkMark network={network} size={18} />}
    </Link>
  )
}

const ProfileMatches = ({ query, network }: { query: string; network: string | null }) => {
  const profiles = useApi<ProfileSearch>(archiveApi.profiles(query.replace(/^#.*/, ''), network))
  if (profiles.status !== 'success' || !profiles.data.profiles.length) return null
  return (
    <section className="archive-block">
      <h2 className="archive-block-title">
        <Icon name="user" size={18} /> Perfiles
      </h2>
      <ul className="archive-profile-list">
        {profiles.data.profiles.slice(0, 8).map((profile) => (
          <li key={`${profile.network}:${profile.username}`}>
            <ProfileChip profile={profile} />
          </li>
        ))}
      </ul>
    </section>
  )
}

// The posts found; more (pages of 20) as the end comes near.
const Results = ({ params, title }: { params: URLSearchParams; title: string }) => {
  const first = useApi<ContentSearch>(archiveApi.search(params))
  const [more, setMore] = useState<StoredPost[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <section className="archive-block">
      <Async state={first} rows={3}>
        {(data) => {
          const posts = [...data.posts, ...more]
          const loadMore = async () => {
            setLoading(true)
            setError(null)
            try {
              const page = await apiGet<ContentSearch>(archiveApi.search(params, posts.length))
              setMore((current) => [...current, ...page.posts])
            } catch (caught) {
              setError(caught instanceof Error ? caught.message : String(caught))
            } finally {
              setLoading(false)
            }
          }
          return (
            <>
              <h2 className="archive-block-title">
                <Icon name="layers" size={18} /> {title}
                <span className="archive-count">{formatCount(data.total)}</span>
              </h2>
              {posts.length > 0 ? (
                <FeedTimeline entries={posts.map(storedEntry)} />
              ) : (
                <div className="archive-empty">
                  <Icon name="search" size={28} />
                </div>
              )}
              <LoadMore hasMore={posts.length < data.total} loading={loading} error={error} onLoad={() => void loadMore()} />
            </>
          )
        }}
      </Async>
    </section>
  )
}

// /archivo: search over everything kept from every network.
export const ArchivePage = () => {
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState(params.get('q') ?? '')
  const q = params.get('q')?.trim() ?? ''
  const network = params.get('network')

  const update: Update = (changes) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )

  const submit = (event: FormEvent) => {
    event.preventDefault()
    update({ q: draft.trim() || null })
  }

  const search = new URLSearchParams(params)

  return (
    <div className="archive archive-home wide">
      <header className="archive-hero">
        <div className="archive-hero-top">
          <h1>Archivo</h1>
          <Link to="/archivo/indice" className="icon-pill" title="Índice y trabajos en segundo plano">
            <Icon name="clock" size={16} /> Índice
          </Link>
        </div>
        <form className="archive-query" onSubmit={submit} role="search">
          <Icon name="search" size={20} />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder='Palabras, "frase exacta", -sin, #hashtag'
            aria-label="Buscar en lo guardado"
          />
          {draft && (
            <button
              type="button"
              className="archive-query-clear"
              aria-label="Borrar"
              onClick={() => {
                setDraft('')
                update({ q: null })
              }}
            >
              <Icon name="close" size={16} />
            </button>
          )}
          <button type="submit" className="primary-button">
            Buscar
          </button>
        </form>
      </header>

      <Overview network={network} onNetwork={(id) => update({ network: id })} />
      <Filters params={params} update={update} />

      {q && !q.startsWith('#') && <ProfileMatches key={`${q}:${network}`} query={q} network={network} />}
      {!q && (
        <HashtagCloud
          onPick={(tag) => {
            setDraft(tag)
            update({ q: tag })
          }}
        />
      )}
      <Results key={search.toString()} params={search} title={q ? 'Publicaciones' : 'Lo último'} />
      <JsonLinks paths={[archiveApi.search(search), archiveApi.stats()]} />
    </div>
  )
}
