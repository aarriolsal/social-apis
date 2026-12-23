import { useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { ContentSearch, ContentStats, ProfileSearch, StoredPost, StoredProfile, TopHashtags } from '@social-apis/db/api-types'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { apiGet, useApi } from '../lib/api'
import { archiveApi, storedEntry } from '../lib/archive'
import { formatCount, formatDate } from '../lib/format'
import { networkById, NETWORKS } from '../networks'

const Stats = () => {
  const stats = useApi<ContentStats>(archiveApi.stats())
  if (stats.status !== 'success') return null
  const data = stats.data
  return (
    <p className="muted archive-stats">
      {formatCount(data.posts)} publicaciones y {formatCount(data.profiles)} perfiles guardados de {data.networks.length}{' '}
      {data.networks.length === 1 ? 'red' : 'redes'}
      {data.oldest && <> desde el {formatDate(data.oldest)}</>}. Se guarda lo que pasa por la app; lo que nadie ve en {data.retention_days}{' '}
      días se borra, salvo lo de perfiles seguidos.
    </p>
  )
}

const ProfileMatches = ({ query, network }: { query: string; network: string | null }) => {
  const profiles = useApi<ProfileSearch>(archiveApi.profiles(query.replace(/^#.*/, ''), network))
  if (profiles.status !== 'success' || !profiles.data.profiles.length) return null
  return (
    <section className="archive-profiles">
      <h2 className="subsection-title">Perfiles</h2>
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

export const ProfileChip = ({ profile }: { profile: StoredProfile }) => {
  const network = networkById(profile.network)
  return (
    <Link
      to={`/archivo/${profile.network}/${encodeURIComponent(profile.username)}`}
      className="archive-profile"
      style={{ '--network': network?.color } as CSSProperties}
    >
      <Avatar src={profile.avatar_url} name={profile.username} size={36} />
      <span>
        <strong>
          {profile.name || profile.username}
          {profile.verified && <VerifiedBadge />}
        </strong>
        <small className="muted">
          {network && <NetworkMark network={network} size={14} />} @{profile.username}
          {profile.followers != null && ` · ${formatCount(profile.followers)} seguidores`}
          {` · ${profile.posts_kept} guardadas`}
        </small>
      </span>
    </Link>
  )
}

const Hashtags = ({ onPick }: { onPick: (tag: string) => void }) => {
  const tags = useApi<TopHashtags>(archiveApi.hashtags())
  if (tags.status !== 'success' || !tags.data.hashtags.length) return null
  return (
    <section>
      <h2 className="subsection-title">Hashtags más usados</h2>
      <ul className="chips">
        {tags.data.hashtags.map((tag) => (
          <li key={tag.tag}>
            <button type="button" className="chip" onClick={() => onPick(`#${tag.tag}`)}>
              #{tag.tag} <small className="muted">{tag.posts}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// The posts found, with «Cargar más» (pages of 20).
const Results = ({ params }: { params: URLSearchParams }) => {
  const first = useApi<ContentSearch>(archiveApi.search(params))
  const [more, setMore] = useState<StoredPost[]>([])
  const [loading, setLoading] = useState(false)

  return (
    <Async state={first} rows={3}>
      {(data) => {
        const posts = [...data.posts, ...more]
        const loadMore = async () => {
          setLoading(true)
          try {
            const page = await apiGet<ContentSearch>(archiveApi.search(params, posts.length))
            setMore((current) => [...current, ...page.posts])
          } finally {
            setLoading(false)
          }
        }
        return (
          <>
            <p className="muted">
              {data.total === 0
                ? 'Nada guardado coincide.'
                : `${formatCount(data.total)} ${data.total === 1 ? 'publicación' : 'publicaciones'}${data.hashtag ? ` con #${data.hashtag}` : ''}`}
            </p>
            {posts.length > 0 && <FeedTimeline entries={posts.map(storedEntry)} />}
            {posts.length < data.total && (
              <div className="load-more">
                <button type="button" className="primary-button" onClick={loadMore} disabled={loading}>
                  {loading ? 'Cargando…' : 'Cargar más'}
                </button>
                <small className="muted">
                  {posts.length} de {formatCount(data.total)}
                </small>
              </div>
            )}
          </>
        )
      }}
    </Async>
  )
}

// /archivo: search over everything kept from every network.
export const ArchivePage = () => {
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState(params.get('q') ?? '')
  const q = params.get('q')?.trim() ?? ''
  const network = params.get('network')

  const update = (changes: Record<string, string | null>) =>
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
    <div className="archive">
      <header className="page-header">
        <h1>Archivo</h1>
        <Stats />
        <p>
          <Link to="/archivo/indice">Índice y trabajos en segundo plano →</Link>
        </p>
      </header>

      <form className="archive-search" onSubmit={submit} role="search">
        <div className="archive-query">
          <Icon name="search" size={18} />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder='Palabras, "frase exacta", a or b, -sin, #hashtag'
            aria-label="Buscar en lo guardado"
          />
          <button type="submit" className="primary-button">
            Buscar
          </button>
        </div>
        <div className="archive-filters">
          <select value={network ?? ''} onChange={(event) => update({ network: event.target.value || null })} aria-label="Red">
            <option value="">Todas las redes</option>
            {NETWORKS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <label>
            Desde <input type="date" value={params.get('from') ?? ''} onChange={(event) => update({ from: event.target.value || null })} />
          </label>
          <label>
            Hasta <input type="date" value={params.get('to') ?? ''} onChange={(event) => update({ to: event.target.value || null })} />
          </label>
          <label>
            <input
              type="checkbox"
              checked={params.get('media') === '1'}
              onChange={(event) => update({ media: event.target.checked ? '1' : null })}
            />{' '}
            Con fotos o vídeos
          </label>
          <select
            value={params.get('sort') ?? 'date'}
            onChange={(event) => update({ sort: event.target.value === 'date' ? null : event.target.value })}
            aria-label="Orden"
          >
            <option value="date">Más recientes</option>
            <option value="relevance">Más relevantes</option>
          </select>
        </div>
      </form>

      {params.get('author') && (
        <p className="hint-inline">
          Solo de @{params.get('author')}{' '}
          <button type="button" className="text-button" onClick={() => update({ author: null })}>
            Quitar
          </button>
        </p>
      )}
      {q && !q.startsWith('#') && <ProfileMatches key={`${q}:${network}`} query={q} network={network} />}
      {!q && (
        <Hashtags
          onPick={(tag) => {
            setDraft(tag)
            update({ q: tag })
          }}
        />
      )}
      <h2 className="subsection-title">{q ? 'Publicaciones' : 'Lo último guardado'}</h2>
      <Results key={search.toString()} params={search} />
      <JsonLinks paths={[archiveApi.search(search), archiveApi.stats()]} />
    </div>
  )
}
