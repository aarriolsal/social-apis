import { useParams } from 'react-router'
import type { InstagramLocation } from '@social-apis/instagram/api-types'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { EntryGrid } from '../../components/library/EntryGrid'
import { instagramEntry } from './feed'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { instagramApi } from './api'
import { formatCount, formatFullCount } from '../../lib/format'
import { useRecordVisit, type LibraryItem } from '../../lib/library'
import { NETWORK } from './shared'
import { t } from '../../lib/i18n'

const libraryItem = (place: InstagramLocation): Omit<LibraryItem, 'at'> => ({
  kind: 'place',
  key: place.id,
  label: `📍 ${place.name}`,
  sublabel: place.category ?? undefined,
  image: place.posts[0]?.thumbnail_url,
  path: `/instagram/locations/${place.id}`,
})

const mapUrl = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=15/${lat}/${lng}`

const LocationHeader = ({ place }: { place: InstagramLocation }) => {
  const address = [place.address, place.zip, place.city].filter(Boolean).join(', ')
  return (
    <section className="profile-header">
      <p className="muted">
        {t('instagram.location')}
        {place.category && ` · ${place.category}`}
      </p>
      <h1>{place.name}</h1>
      {place.posts_count != null && (
        <p className="profile-stats">
          <span>
            <strong title={formatFullCount(place.posts_count)}>{formatCount(place.posts_count)}</strong> {t('net.postsWord')}
          </span>
        </p>
      )}
      {(address || place.phone || place.website || place.lat != null) && (
        <p className="profile-stats">
          {address && <span>{address}</span>}
          {place.phone && (
            <a href={`tel:${place.phone}`} className="profile-link">
              {place.phone}
            </a>
          )}
          {place.website && (
            <a href={place.website} target="_blank" rel="noreferrer noopener" className="profile-link">
              <Icon name="link" size={14} /> {place.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
            </a>
          )}
          {place.lat != null && place.lng != null && (
            <a href={mapUrl(place.lat, place.lng)} target="_blank" rel="noreferrer noopener" className="profile-link">
              <Icon name="external" size={14} /> {t('instagram.viewOnMap')}
            </a>
          )}
        </p>
      )}
      <div className="profile-actions">
        <FollowButton network={NETWORK} item={libraryItem(place)} />
        <a href={place.url} target="_blank" rel="noreferrer noopener" className="text-button">
          <Icon name="external" size={14} /> {t('net.viewOnNetwork', { network: 'Instagram' })}
        </a>
      </div>
    </section>
  )
}

export const InstagramLocationPage = () => {
  const { id = '' } = useParams()
  const place = useApi<InstagramLocation>(instagramApi.location(id))
  useRecordVisit(NETWORK, place.status === 'success' ? libraryItem(place.data) : null)

  return (
    <>
      <Async
        state={place}
        rows={2}
        notFound={
          <div className="error-state" role="status">
            <strong>{t('net.notFound')}</strong>
            <span>{t('instagram.locationNotFound', { id })}</span>
          </div>
        }
      >
        {(data) => (
          <>
            <LocationHeader place={data} />
            <h2 className="section-title">{t('instagram.featured')}</h2>
            <EntryGrid entries={data.posts.map((post) => instagramEntry(post))} shape="square" showAuthor />
            {data.posts.length > 0 && <p className="hint-inline muted">{t('instagram.locationNote')}</p>}
          </>
        )}
      </Async>
      <JsonLinks paths={[instagramApi.location(id)]} />
    </>
  )
}
