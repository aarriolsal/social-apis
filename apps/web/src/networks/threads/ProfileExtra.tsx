import { Link } from 'react-router'
import type { ThreadsProfile, ThreadsUserInterests, ThreadsUserLinks } from '@social-apis/threads/api-types'
import { ProfileLinks } from '../../components/ProfileLinks'
import { useApi } from '../../lib/api'
import { linkLabel } from '../../lib/format'
import { threadsApi } from './api'
import { t } from '../../lib/i18n'

// Its links and the topics it's interested in, which Threads gives apart (extras: without
// them, nothing shows).
export const ProfileExtra = ({ profile }: { profile: ThreadsProfile }) => {
  const interests = useApi<ThreadsUserInterests>(threadsApi.userInterests(profile.username))
  const links = useApi<ThreadsUserLinks>(threadsApi.userLinks(profile.username))
  return (
    <>
      {links.status === 'success' && links.data.links.length > 0 && (
        <div>
          <ProfileLinks links={links.data.links.map((link) => ({ label: link.title || linkLabel(link.url), href: link.url }))} />
        </div>
      )}
      {interests.status === 'success' && interests.data.interests.length > 0 && (
        <ul className="chips" aria-label={t('net.interests')}>
          {interests.data.interests.map((interest) => (
            <li key={interest.id}>
              <Link to={`/threads/tag/${encodeURIComponent(interest.name)}`} className="chip">
                {interest.display_name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
