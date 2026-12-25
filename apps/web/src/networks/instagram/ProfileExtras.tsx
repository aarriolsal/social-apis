import { Link } from 'react-router'
import type { InstagramProfile, InstagramSimilarAccounts } from '@social-apis/instagram/api-types'
import { Avatar, VerifiedBadge } from '../../components/Avatar'
import { useApi } from '../../lib/api'
import { instagramApi } from './api'
import { t } from '../../lib/i18n'

// Its highlighted stories, by their covers.
export const Highlights = ({ profile }: { profile: InstagramProfile }) =>
  profile.highlights.length ? (
    <ul className="highlights" aria-label={t('instagram.highlights')}>
      {profile.highlights.map((highlight) => (
        <li key={highlight.id}>
          <Avatar src={highlight.cover_url} name={highlight.title} size={64} />
          <span>{highlight.title}</span>
        </li>
      ))}
    </ul>
  ) : null

// "Suggested for you" accounts, in a row of avatars like Instagram's.
export const SimilarAccounts = ({ profile }: { profile: InstagramProfile }) => {
  const similar = useApi<InstagramSimilarAccounts>(instagramApi.similar(profile.username))
  // An extra: if Instagram does not give them, the section just does not show.
  if (similar.status !== 'success' || !similar.data.accounts.length) return null

  return (
    <>
      <h2 className="section-title">{t('instagram.similar')}</h2>
      <ul className="account-row">
        {similar.data.accounts.map((account) => (
          <li key={account.username}>
            <Link to={`/instagram/@${account.username}`} title={account.full_name ?? account.username}>
              <Avatar src={account.profile_pic_url} name={account.username} size={64} />
              <span>
                {account.username}
                {account.is_verified && <VerifiedBadge />}
              </span>
              {account.full_name && <small className="muted">{account.full_name}</small>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
