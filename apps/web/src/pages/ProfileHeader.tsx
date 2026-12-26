// A profile's header, the same in every network: who it is, what it says, its counts and
// links. Media networks show its picture big beside it, as Instagram and TikTok do.
import { Link } from 'react-router'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { FollowButton } from '../components/FollowButton'
import { Icon } from '../components/Icons'
import { ProfileLinks } from '../components/ProfileLinks'
import { RichText } from '../components/RichText'
import { formatCount, formatFullCount } from '../lib/format'
import { t } from '../lib/i18n'
import type { LibraryItem } from '../lib/library'
import type { Network } from '../networks'
import type { ProfileView } from '../networks/types'

const Stat = ({ value, label }: { value: number | null | undefined; label: string }) =>
  value == null ? null : (
    <span>
      <strong title={formatFullCount(value)}>{formatCount(value)}</strong> {label}
    </span>
  )

// Its name, @name and what follows it (pronouns, a private account…).
const ProfileTitle = ({ view }: { view: ProfileView }) => (
  <div>
    <h1>{view.name || view.username}</h1>
    <p className="profile-handle">
      @{view.username}
      {view.verified && <VerifiedBadge />}
      {view.notes?.map((note) => (
        <span key={note} className="muted">
          {' '}
          · {note}
        </span>
      ))}
    </p>
  </div>
)

// What the network says of it (where, since when…), some of it a link.
const ProfileFacts = ({ facts }: { facts: NonNullable<ProfileView['facts']> }) =>
  facts.length > 0 && (
    <p className="profile-stats">
      {facts.map((fact) =>
        fact.href ? (
          <a key={fact.text} href={fact.href} target="_blank" rel="noreferrer noopener" className="profile-link">
            {fact.icon && <Icon name={fact.icon} size={14} />} {fact.text}
          </a>
        ) : (
          <span key={fact.text} className={fact.muted ? 'muted' : undefined}>
            {fact.text}
          </span>
        ),
      )}
    </p>
  )

// Its counts (followers, posts…), those it gives.
const ProfileStats = ({ stats }: { stats: ProfileView['stats'] }) =>
  stats.some((stat) => stat.value != null) && (
    <p className="profile-stats">
      {stats.map((stat) => (
        <Stat key={stat.label} value={stat.value} label={stat.label} />
      ))}
    </p>
  )

// The topics it's about, each opening its page.
const ProfileChips = ({ chips }: { chips: NonNullable<ProfileView['chips']> }) =>
  chips.length > 0 && (
    <ul className="chips" aria-label={t('postPage.topics')}>
      {chips.map((chip) => (
        <li key={chip.to}>
          <Link to={chip.to} className="chip">
            {chip.label}
          </Link>
        </li>
      ))}
    </ul>
  )

// Following it in the app, and its page on the network.
const ProfileActions = ({ network, view, item }: { network: Network; view: ProfileView; item: Omit<LibraryItem, 'at'> }) => (
  <div className="profile-actions">
    {view.followable !== false && <FollowButton network={network.id} item={item} />}
    {view.url && (
      <a href={view.url} target="_blank" rel="noreferrer noopener" className="text-button">
        <Icon name="external" size={14} /> {t('postPage.viewOn', { network: network.name })}
      </a>
    )}
  </div>
)

// `item`: what following it keeps; `data`: the network's answer, for its own parts.
export const ProfileHeader = ({
  network,
  view,
  data,
  item,
}: {
  network: Network
  view: ProfileView
  data: unknown
  item: Omit<LibraryItem, 'at'>
}) => {
  const { Avatar: CustomAvatar, Extra } = network.profile
  const media = network.type === 'media'
  const size = media ? 112 : 84
  const picture = CustomAvatar ? <CustomAvatar profile={data} size={size} /> : <Avatar src={view.avatar} name={view.username} size={size} />
  return (
    <section className={media ? 'profile-header with-photo' : 'profile-header'}>
      {view.banner && <img className="profile-banner" src={view.banner} alt="" referrerPolicy="no-referrer" />}
      <div className="profile-main">
        <div className="profile-top">
          <ProfileTitle view={view} />
          {!media && picture}
        </div>
        {view.live && (
          <a href={view.live} target="_blank" rel="noreferrer noopener" className="live-badge">
            {t('postPage.liveNow')}
          </a>
        )}
        {view.bio && <RichText text={view.bio} links={network.textLinks} />}
        {view.links && view.links.length > 0 && (
          <div>
            <ProfileLinks links={view.links} />
          </div>
        )}
        {view.facts && <ProfileFacts facts={view.facts} />}
        <ProfileStats stats={view.stats} />
        <ProfileActions network={network} view={view} item={item} />
        {view.chips && <ProfileChips chips={view.chips} />}
        {Extra && <Extra profile={data} />}
      </div>
      {media && picture}
    </section>
  )
}
