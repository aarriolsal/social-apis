import { useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router'
import type { TelegramPost, TelegramPosts, TelegramProfile, TelegramSearch } from '@social-apis/telegram/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { NotFound } from '../../components/NotFound'
import { RichText } from '../../components/RichText'
import { Async } from '../../components/States'
import { apiGet, useApi } from '../../lib/api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { telegramApi } from './api'
import { TELEGRAM_LINKS } from './links'
import { PostList } from './PostCard'

const NETWORK = 'telegram'

const TYPE_LABEL = { channel: 'Canal', group: 'Grupo', user: 'Persona', bot: 'Bot' } as const

// Why the posts can't be seen, by kind of chat.
const NO_POSTS = {
  channel: 'Este canal tiene desactivada su vista pública: sus mensajes solo se ven en Telegram.',
  group: 'Telegram no enseña sin cuenta los mensajes de los grupos, solo su ficha.',
  user: 'Es una persona: Telegram solo enseña su ficha.',
  bot: 'Es un bot: se usa desde Telegram.',
} as const

const libraryItem = (profile: TelegramProfile): Omit<LibraryItem, 'at'> => ({
  kind: 'profile',
  key: profile.username,
  label: `@${profile.username}`,
  sublabel: profile.title || undefined,
  image: profile.photo_url,
  path: `/telegram/@${profile.username}`,
})

const Count = ({ value, label }: { value: number | null | undefined; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

const ProfileHeader = ({ profile }: { profile: TelegramProfile }) => (
  <section className="profile-header">
    <div className="profile-top">
      <div>
        <h1>{profile.title}</h1>
        <p className="profile-handle">
          @{profile.username}
          {profile.verified && <VerifiedBadge />}
          <span className="muted"> · {TYPE_LABEL[profile.type]}</span>
        </p>
      </div>
      <Avatar src={profile.photo_url} name={profile.username} size={84} />
    </div>
    {profile.description && <RichText text={profile.description} links={TELEGRAM_LINKS} />}
    <p className="profile-stats">
      <Count value={profile.subscribers} label="suscriptores" />
      <Count value={profile.members} label="miembros" />
      <Count value={profile.online} label="en línea" />
      <Count value={profile.monthly_users} label="usuarios al mes" />
      <Count value={profile.counters?.photos} label="fotos" />
      <Count value={profile.counters?.videos} label="vídeos" />
      <Count value={profile.counters?.files} label="archivos" />
      <Count value={profile.counters?.links} label="enlaces" />
    </p>
    <div className="profile-actions">
      {profile.has_preview && <FollowButton network={NETWORK} item={libraryItem(profile)} />}
      <a href={profile.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> Ver en Telegram
      </a>
    </div>
  </section>
)

type Page = { posts: TelegramPost[]; next_before: number | null }

// A channel's posts (or those matching a search), newest first, with «Cargar anteriores».
const ChannelPosts = ({ first, pathFor, empty }: { first: Page; pathFor: (before: number) => string; empty: string }) => {
  const [posts, setPosts] = useState(first.posts)
  const [before, setBefore] = useState(first.next_before)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadOlder = async () => {
    if (!before) return
    setLoading(true)
    setError(null)
    try {
      const page = await apiGet<Page>(pathFor(before))
      setPosts((current) => [...page.posts.filter((post) => !current.some((known) => known.id === post.id)), ...current])
      setBefore(page.posts.length ? page.next_before : null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <PostList posts={posts} empty={empty} />
      {posts.length > 0 && (
        <div className="load-more">
          {before ? (
            <button type="button" className="primary-button" onClick={loadOlder} disabled={loading}>
              {loading ? 'Cargando…' : 'Cargar anteriores'}
            </button>
          ) : (
            <p className="muted">No hay más mensajes.</p>
          )}
          {error && <p className="error-text">No se pudieron cargar: {error}</p>}
          <small className="muted">{posts.length} mensajes</small>
        </div>
      )}
    </>
  )
}

// The channel's own search (?q= in the URL, to share or reload it).
const SearchBox = ({ query, onSearch }: { query: string; onSearch: (query: string) => void }) => {
  const [value, setValue] = useState(query)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSearch(value.trim())
  }
  return (
    <form className="tg-search" onSubmit={submit} role="search">
      <Icon name="search" size={16} />
      <input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Buscar en este canal (texto o #etiqueta)" />
      {query && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setValue('')
            onSearch('')
          }}
        >
          Quitar
        </button>
      )}
    </form>
  )
}

const Latest = ({ username }: { username: string }) => {
  const posts = useApi<TelegramPosts>(telegramApi.posts(username))
  return (
    <Async state={posts} rows={3}>
      {(data) => (
        <ChannelPosts first={data} pathFor={(before) => telegramApi.posts(username, { before })} empty="Este canal no tiene mensajes." />
      )}
    </Async>
  )
}

const Found = ({ username, query }: { username: string; query: string }) => {
  const results = useApi<TelegramSearch>(telegramApi.search(username, query))
  return (
    <Async state={results} rows={3}>
      {(data) => (
        <ChannelPosts
          first={data}
          pathFor={(before) => telegramApi.search(username, query, before)}
          empty={`Ningún mensaje de este canal contiene «${query}».`}
        />
      )}
    </Async>
  )
}

export const TelegramProfilePage = () => {
  const { handle = '' } = useParams()
  const username = handle.startsWith('@') ? handle.slice(1) : null
  const [params, setParams] = useSearchParams()
  const query = params.get('q')?.trim() ?? ''
  const profile = useApi<TelegramProfile>(username ? telegramApi.user(username) : null)
  useRecordVisit(NETWORK, profile.status === 'success' && profile.data.has_preview ? libraryItem(profile.data) : null)

  if (!username) return <NotFound />

  const search = (next: string) =>
    setParams(
      (previous) => {
        const updated = new URLSearchParams(previous)
        if (next) updated.set('q', next)
        else updated.delete('q')
        return updated
      },
      { replace: true },
    )

  return (
    <Async state={profile} rows={1}>
      {(data) => (
        <>
          <ProfileHeader profile={data} />
          {data.has_preview ? (
            <>
              <SearchBox key={query} query={query} onSearch={search} />
              {query ? <Found key={query} username={data.username} query={query} /> : <Latest username={data.username} />}
            </>
          ) : (
            <p className="hint">{NO_POSTS[data.type]}</p>
          )}
          <JsonLinks
            paths={[
              telegramApi.user(data.username),
              ...(data.has_preview ? [query ? telegramApi.search(data.username, query) : telegramApi.posts(data.username)] : []),
            ]}
          />
        </>
      )}
    </Async>
  )
}
