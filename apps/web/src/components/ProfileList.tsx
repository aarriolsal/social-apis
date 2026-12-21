import { Link } from 'react-router'
import type { ThreadsProfileSummary } from '@social-apis/threads/api-types'
import { Avatar, VerifiedBadge } from './Avatar'

export const ProfileList = ({ profiles }: { profiles: ThreadsProfileSummary[] }) => {
  if (!profiles.length) return <p className="empty">No hay perfiles.</p>

  return (
    <ul className="profile-list">
      {profiles.map((profile) => (
        <li key={profile.id}>
          <Link to={`/threads/@${profile.username}`} className="profile-row">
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
