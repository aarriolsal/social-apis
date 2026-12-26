// The archive's filters: the dialog with all of them and the pills of those in use.
import type { ReactNode } from 'react'
import type { ContentStats, TopHashtags } from '@social-apis/db/apiTypes'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { useApi } from '../lib/api'
import { formatCount } from '../lib/format'
import { t } from '../lib/i18n'
import { archiveApi } from '../networks/archive'
import { networkById } from '../networks/registry'
import { CLOUD_SIZE, FILTER_KEYS, MATCHES, ORIGINS, SORTS, tagsOf, withTags, type Update } from './archiveParams'

type FilterProps = { params: URLSearchParams; update: Update }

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

// The most used hashtags, sized by how much; several can be chosen, matching any or all.
const HashtagCloud = ({ params, update }: FilterProps) => {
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
    update(withTags(next))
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
                style={{ '--weight': weight.toFixed(2) }}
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

// Newest first, or the best matches first.
const SortFilter = ({ params, update }: FilterProps) => {
  const sort = params.get('sort') ?? 'date'
  return (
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
  )
}

// What the posts hold (media, deleted) and between which dates.
const ContentFilter = ({ params, update }: FilterProps) => {
  const media = params.get('media') === '1'
  const deleted = params.get('deleted') === '1'
  return (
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
  )
}

// Where the posts were kept from besides their author.
const OriginFilter = ({ params, update }: FilterProps) => (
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
)

// Every filter, in one dialog opened from the search box, so the page shows only results.
export const FilterDialog = ({ open, onClose, params, update }: FilterProps & { open: boolean; onClose: () => void }) => (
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
      <SortFilter params={params} update={update} />
      <ContentFilter params={params} update={update} />
      <NetworkPicker network={params.get('network')} onNetwork={(id) => update({ network: id })} />
      <OriginFilter params={params} update={update} />
      <HashtagCloud params={params} update={update} />
    </div>
  </Dialog>
)

// The filters in use, each removable, under the search box.
export const ActiveFilters = ({ params, update }: FilterProps) => {
  const networkId = params.get('network')
  const network = networkId ? networkById(networkId) : undefined
  const pills: { key: string; label: string; icon?: ReactNode }[] = []
  if (networkId)
    pills.push({
      key: 'network',
      label: network?.name ?? networkId,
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
    update(withTags(rest))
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
