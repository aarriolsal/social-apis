import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useUpdateParams } from '../lib/useUpdateParams'
import type { ContentSearch, ContentStats, ProfileSearch, StoredPost, StoredProfile } from '@social-apis/db/apiTypes'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { JsonLinks } from '../components/JsonLinks'
import { FeedTimeline } from '../components/library/ForYou'
import { LoadMore } from '../components/LoadMore'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { apiGet, useApi } from '../lib/api'
import { archiveApi, storedEntry } from '../networks/archive'
import { formatCount } from '../lib/format'
import { networkById } from '../networks'
import { language, t } from '../lib/i18n'
import { errorMessage } from '../lib/errors'
import { ActiveFilters, FilterDialog } from './ArchiveFilters'
import { filterCount } from './archiveParams'

const SHORT_DATE = new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', year: 'numeric' })

const Figure = ({ value, label }: { value: string; label: string }) => (
  <li>
    <strong>{value}</strong> {label}
  </li>
)

// The totals, in a line.
const Totals = () => {
  const stats = useApi<ContentStats>(archiveApi.stats())
  if (stats.status !== 'success') return null
  const data = stats.data
  return (
    <ul className="archive-figures">
      <Figure value={formatCount(data.posts)} label={t('archive.posts')} />
      <Figure value={formatCount(data.profiles)} label={t('archive.profiles')} />
      <Figure value={formatCount(data.hashtags)} label={t('archive.hashtags')} />
      {data.oldest && (
        <li>
          {t('archive.since')} <strong>{SHORT_DATE.format(new Date(data.oldest))}</strong>
        </li>
      )}
    </ul>
  )
}

export const ProfileChip = ({ profile }: { profile: StoredProfile }) => {
  const network = networkById(profile.network)
  return (
    <Link
      to={`/archivo/${profile.network}/${encodeURIComponent(profile.username)}`}
      className="archive-profile"
      style={{ '--network': network?.color }}
    >
      <Avatar src={profile.avatar_url} name={profile.username} size={44} />
      <span className="archive-profile-text">
        <strong>
          {profile.name || profile.username}
          {profile.verified && <VerifiedBadge />}
        </strong>
        <small className="muted">@{profile.username}</small>
        <small className="archive-profile-figures">
          {profile.followers != null && <span>{t('archive.followers', { count: formatCount(profile.followers) })}</span>}
          <span>{t('archive.kept', { count: profile.posts_kept })}</span>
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
        <Icon name="user" size={18} /> {t('archive.profilesTitle')}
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
              setError(errorMessage(caught))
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
                <FeedTimeline
                  entries={posts.map(storedEntry)}
                  footer={<LoadMore hasMore={posts.length < data.total} loading={loading} error={error} onLoad={() => void loadMore()} />}
                />
              ) : (
                <div className="archive-empty">
                  <Icon name="search" size={28} />
                </div>
              )}
            </>
          )
        }}
      </Async>
    </section>
  )
}

// /archivo: search over everything kept from every network.
export const ArchivePage = () => {
  const [params, update] = useUpdateParams()
  const [draft, setDraft] = useState(params.get('q') ?? '')
  const q = params.get('q')?.trim() ?? ''
  const network = params.get('network')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filters = filterCount(params)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    update({ q: draft.trim() || null })
  }

  const search = new URLSearchParams(params)

  return (
    <div className="archive archive-home wide">
      <header className="archive-hero">
        <div className="archive-hero-top">
          <h1>{t('archive.title')}</h1>
        </div>
        <form className="archive-query" onSubmit={submit} role="search">
          <Icon name="search" size={20} />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t('archive.placeholder')}
            aria-label={t('archive.searchLabel')}
          />
          {draft && (
            <button
              type="button"
              className="archive-query-clear"
              aria-label={t('archive.clear')}
              onClick={() => {
                setDraft('')
                update({ q: null })
              }}
            >
              <Icon name="close" size={16} />
            </button>
          )}
          <button
            type="button"
            className={filters ? 'archive-filter-button active' : 'archive-filter-button'}
            aria-label={t('archive.filters')}
            title={t('archive.filters')}
            onClick={() => setFiltersOpen(true)}
          >
            <Icon name="sliders" size={18} />
            {filters > 0 && <span className="archive-filter-count">{filters}</span>}
          </button>
          <button type="submit" className="primary-button">
            {t('common.search')}
          </button>
        </form>
        <Totals />
      </header>

      <ActiveFilters params={params} update={update} />
      <FilterDialog open={filtersOpen} onClose={() => setFiltersOpen(false)} params={params} update={update} />

      {q && !q.startsWith('#') && <ProfileMatches key={`${q}:${network}`} query={q} network={network} />}
      <Results
        key={search.toString()}
        params={search}
        title={q || params.get('hashtag') || params.get('origin') ? t('archive.postsTitle') : t('archive.latest')}
      />
      <JsonLinks paths={[archiveApi.search(search), archiveApi.stats()]} />
    </div>
  )
}
