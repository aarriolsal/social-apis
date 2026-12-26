import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useUpdateParams } from '../lib/useUpdateParams'
import type { ContentSearch, ContentStats, ProfileSearch, StoredPost, StoredProfile, TopHashtags } from '@social-apis/db/api-types'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Dialog } from '../components/Dialog'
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

type Update = (changes: Record<string, string | null>) => void

const SHORT_DATE = new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', year: 'numeric' })
// Enough for a glance; the rest come up by searching.
const CLOUD_SIZE = 28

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

// The networks with what each has kept; one filters by it.
const NetworkPicker = ({ network, onNetwork }: { network: string | null; onNetwork: (id: string | null) => void }) => {
  const stats = useApi<ContentStats>(archiveApi.stats())
  if (stats.status !== 'success') return null
  const byPosts = [...stats.data.networks].sort((a, b) => b.posts - a.posts)
  return (
    <section className="filter-panel-section">
      <h3>{t('archive.networks')}</h3>
      <ul className="filter-options">
        <li>
          <button type="button" className={!network ? 'filter-option active' : 'filter-option'} onClick={() => onNetwork(null)}>
            <Icon name="layers" size={16} /> {t('archive.all')} <small>{formatCount(stats.data.posts)}</small>
          </button>
        </li>
        {byPosts.map((item) => {
          const info = networkById(item.network)
          if (!info) return null
          return (
            <li key={item.network}>
              <button
                type="button"
                className={network === item.network ? 'filter-option active' : 'filter-option'}
                onClick={() => onNetwork(network === item.network ? null : item.network)}
              >
                <NetworkMark network={info} size={16} /> {info.name} <small>{formatCount(item.posts)}</small>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const SORTS = [
  ['date', t('archive.recent')],
  ['relevance', t('archive.relevant')],
] as const

const FILTER_KEYS = ['network', 'origin', 'hashtag', 'hashtag_mode', 'media', 'deleted', 'from', 'to', 'sort', 'author'] as const

// Where posts were kept from besides their author (as /api/content/search's origin=).
const ORIGINS = [
  ['trend', t('stats.origin.trend')],
  ['search', t('stats.origin.search')],
  ['tag', t('stats.origin.tag')],
  ['place', t('stats.origin.place')],
  ['community', t('stats.origin.community')],
  ['story', t('stats.origin.story')],
] as const

// The chosen hashtags travel as ?hashtag=a,b (&hashtag_mode=all to need every one).
const tagsOf = (params: URLSearchParams) => (params.get('hashtag') ?? '').split(',').filter(Boolean)
const MATCHES = [
  ['any', t('archive.any')],
  ['all', t('archive.every')],
] as const

// Every filter, in one dialog opened from the search box, so the page shows only results.
const FilterDialog = ({
  open,
  onClose,
  params,
  update,
}: {
  open: boolean
  onClose: () => void
  params: URLSearchParams
  update: Update
}) => {
  const sort = params.get('sort') ?? 'date'
  const media = params.get('media') === '1'
  const deleted = params.get('deleted') === '1'
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('archive.filters')}
      footer={
        <>
          <button
            type="button"
            className="secondary-button"
            onClick={() => update(Object.fromEntries(FILTER_KEYS.map((key) => [key, null])))}
          >
            {t('filters.clear')}
          </button>
          <button type="button" className="primary-button" onClick={onClose}>
            {t('archive.seeResults')}
          </button>
        </>
      }
    >
      <div className="filter-dialog">
        <section className="filter-panel-section">
          <h3>{t('archive.sort')}</h3>
          <div className="segmented" role="tablist" aria-label={t('archive.sort')}>
            {SORTS.map(([id, label]) => (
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
        </section>
        <section className="filter-panel-section">
          <h3>{t('archive.contentDates')}</h3>
          <div className="filter-options">
            <button
              type="button"
              className={media ? 'filter-option active' : 'filter-option'}
              aria-pressed={media}
              onClick={() => update({ media: media ? null : '1' })}
            >
              <Icon name="image" size={16} /> {t('archive.withMedia')}
            </button>
            <button
              type="button"
              className={deleted ? 'filter-option active' : 'filter-option'}
              aria-pressed={deleted}
              title={t('archive.deletedHint')}
              onClick={() => update({ deleted: deleted ? null : '1' })}
            >
              <Icon name="close" size={16} /> {t('archive.deleted')}
            </button>
            <label className={params.get('from') ? 'filter-option active' : 'filter-option'}>
              <Icon name="calendar" size={16} /> {t('archive.from')}
              <input type="date" value={params.get('from') ?? ''} onChange={(event) => update({ from: event.target.value || null })} />
            </label>
            <label className={params.get('to') ? 'filter-option active' : 'filter-option'}>
              <Icon name="calendar" size={16} /> {t('archive.to')}
              <input type="date" value={params.get('to') ?? ''} onChange={(event) => update({ to: event.target.value || null })} />
            </label>
          </div>
        </section>
        <NetworkPicker network={params.get('network')} onNetwork={(id) => update({ network: id })} />
        <section className="filter-panel-section">
          <h3>{t('archive.origin')}</h3>
          <div className="filter-options">
            {ORIGINS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={params.get('origin') === id ? 'filter-option active' : 'filter-option'}
                aria-pressed={params.get('origin') === id}
                onClick={() => update({ origin: params.get('origin') === id ? null : id })}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
        <HashtagCloud params={params} update={update} />
      </div>
    </Dialog>
  )
}

// The filters in use, each removable, under the search box.
const ActiveFilters = ({ params, update }: { params: URLSearchParams; update: Update }) => {
  const network = params.get('network') ? networkById(params.get('network')!) : undefined
  const pills: { key: string; label: string; icon?: ReactNode }[] = []
  if (params.get('network'))
    pills.push({
      key: 'network',
      label: network?.name ?? params.get('network')!,
      icon: network && <NetworkMark network={network} size={14} />,
    })
  const origin = ORIGINS.find(([id]) => id === params.get('origin'))
  if (origin) pills.push({ key: 'origin', label: origin[1] })
  if (params.get('sort') === 'relevance') pills.push({ key: 'sort', label: t('archive.relevant') })
  if (params.get('media') === '1') pills.push({ key: 'media', label: t('archive.withMedia'), icon: <Icon name="image" size={14} /> })
  if (params.get('deleted') === '1') pills.push({ key: 'deleted', label: t('archive.deleted'), icon: <Icon name="close" size={14} /> })
  if (params.get('from'))
    pills.push({ key: 'from', label: t('archive.fromValue', { date: params.get('from') }), icon: <Icon name="calendar" size={14} /> })
  if (params.get('to'))
    pills.push({ key: 'to', label: t('archive.toValue', { date: params.get('to') }), icon: <Icon name="calendar" size={14} /> })
  if (params.get('author')) pills.push({ key: 'author', label: `@${params.get('author')}` })
  const tags = tagsOf(params)
  const all = params.get('hashtag_mode') === 'all'
  if (!pills.length && !tags.length) return null
  const removeTag = (tag: string) => {
    const rest = tags.filter((item) => item !== tag)
    update({ hashtag: rest.join(',') || null, ...(rest.length < 2 ? { hashtag_mode: null } : {}) })
  }
  return (
    <ul className="archive-filters">
      {tags.map((tag, index) => (
        <li key={tag} className="archive-filter-tag">
          {index > 0 && (
            <button
              type="button"
              className="filter-joiner"
              onClick={() => update({ hashtag_mode: all ? null : 'all' })}
              title={all ? t('archive.allTags') : t('archive.anyTag')}
            >
              {all ? t('archive.and') : t('archive.or')}
            </button>
          )}
          <button type="button" className="filter-pill active" onClick={() => removeTag(tag)} title={t('common.remove')}>
            #{tag} <Icon name="close" size={14} />
          </button>
        </li>
      ))}
      {pills.map((pill) => (
        <li key={pill.key}>
          <button type="button" className="filter-pill active" onClick={() => update({ [pill.key]: null })} title={t('common.remove')}>
            {pill.icon}
            {pill.label} <Icon name="close" size={14} />
          </button>
        </li>
      ))}
    </ul>
  )
}

// The most used hashtags, sized by how much; several can be chosen, matching any or all.
const HashtagCloud = ({ params, update }: { params: URLSearchParams; update: Update }) => {
  const tags = useApi<TopHashtags>(archiveApi.hashtags())
  if (tags.status !== 'success' || !tags.data.hashtags.length) return null
  const chosen = tagsOf(params)
  // The chosen ones stay in sight even if they aren't among the most used.
  const top = tags.data.hashtags.slice(0, CLOUD_SIZE)
  const shown = [...chosen.filter((tag) => !top.some((item) => item.tag === tag)).map((tag) => ({ tag, posts: 0 })), ...top]
  const counts = top.map((tag) => tag.posts)
  const min = Math.min(...counts)
  const span = Math.max(...counts) - min || 1
  const mode = params.get('hashtag_mode') === 'all' ? 'all' : 'any'
  const toggle = (tag: string) => {
    const next = chosen.includes(tag) ? chosen.filter((item) => item !== tag) : [...chosen, tag]
    update({ hashtag: next.join(',') || null, ...(next.length < 2 ? { hashtag_mode: null } : {}) })
  }
  return (
    <section className="filter-panel-section">
      <div className="filter-panel-head">
        <h3>{t('archive.hashtagsTitle')}</h3>
        {chosen.length > 1 && (
          <div className="segmented small" role="tablist" aria-label={t('archive.match')}>
            {MATCHES.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={mode === id}
                className={mode === id ? 'active' : undefined}
                onClick={() => update({ hashtag_mode: id === 'all' ? 'all' : null })}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <ul className="hashtag-cloud">
        {shown.map((tag) => {
          const weight = tag.posts ? (tag.posts - min) / span : 0
          const on = chosen.includes(tag.tag)
          return (
            <li key={tag.tag}>
              <button
                type="button"
                className={on ? 'active' : undefined}
                aria-pressed={on}
                onClick={() => toggle(tag.tag)}
                style={{ '--weight': weight.toFixed(2) } as CSSProperties}
              >
                #{tag.tag}
                {tag.posts > 0 && <small>{formatCount(tag.posts)}</small>}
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
  const filters = FILTER_KEYS.filter((key) => key !== 'hashtag' && key !== 'hashtag_mode' && params.get(key)).length + tagsOf(params).length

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
