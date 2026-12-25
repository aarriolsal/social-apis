import { Link } from 'react-router'
import { Avatar, VerifiedBadge } from './Avatar'
import { t } from '../lib/i18n'

type ProfileSummary = {
  username: string
  full_name?: string | null
  biography?: string | null
  is_verified?: boolean
  profile_pic_url?: string | null
}

// `pathFor` says which page each profile opens (Threads by default).
export const ProfileList = ({
  profiles,
  pathFor = (username) => `/threads/@${username}`,
}: {
  profiles: ProfileSummary[]
  pathFor?: (username: string) => string
}) => {
  if (!profiles.length) return <p className="empty">{t('profileList.empty')}</p>

  return (
    <ul className="profile-list">
      {profiles.map((profile) => (
        <li key={profile.username}>
          <Link to={pathFor(profile.username)} className="profile-row">
            <Avatar src={profile.profile_pic_url} name={profile.username} size={44} />
            <span className="profile-row-text">
              <span className="profile-row-name">
                <strong>{profile.username}</strong>
                {profile.is_verified && <VerifiedBadge />}
              </span>
              {profile.full_name && <span className="muted">{profile.full_name}</span>}
              {profile.biography && <span className="profile-row-bio">{profile.biography}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
