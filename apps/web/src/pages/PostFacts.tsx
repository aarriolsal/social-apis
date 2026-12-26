import { Link } from 'react-router'
import { Avatar, VerifiedBadge } from '../components/Avatar'
import { Icon } from '../components/Icons'
import { Reactions } from '../components/library/CommentList'
import type { FeedEntry } from '../lib/feed'
import { formatCount, formatFullCount } from '../lib/format'
import { t } from '../lib/i18n'
import type { Network } from '../networks'
import type { PostDetails } from '../networks/types'

// Where it was, its sound, its topics, who is in it… (whatever the network gives).
export const PostFacts = ({ network, details }: { network: Network; details: PostDetails }) => (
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
                const path = person.handle ? network.textLinks.mention(person.handle) : null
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
export const PostMetrics = ({ entry }: { entry: FeedEntry }) => (
  <p className="post-metrics">
    {entry.reactions?.length ? (
      <Reactions reactions={entry.reactions} />
    ) : (
      entry.likes != null && (
        <span title={`${formatFullCount(entry.likes)} ${t('counts.likes')}`}>
          <Icon name="heart" size={16} /> {formatCount(entry.likes)}
        </span>
      )
    )}
    {entry.replies != null && (
      <span title={`${formatFullCount(entry.replies)} ${t('counts.comments')}`}>
        <Icon name="reply" size={16} /> {formatCount(entry.replies)}
      </span>
    )}
    {entry.extra?.map(({ label, icon, value }) =>
      value ? (
        <span key={label} title={`${formatFullCount(value)} ${label}`}>
          <Icon name={icon} size={16} /> {formatCount(value)}
        </span>
      ) : null,
    )}
    {entry.views != null && <span className="muted">{t('postPage.views', { count: formatFullCount(entry.views) })}</span>}
  </p>
)
