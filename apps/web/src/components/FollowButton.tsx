import { useFollowing, type LibraryItem } from '../lib/library'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

// Follow a profile, tag, place or community: it shows up in «Seguidos» and its posts in «Siguiendo».
export const FollowButton = ({ network, item }: { network: string; item: Omit<LibraryItem, 'at'> }) => {
  const { isFollowing, toggle } = useFollowing(network)
  const saved = isFollowing(item)

  return (
    <button
      type="button"
      className={saved ? 'favorite-button saved' : 'favorite-button'}
      title={saved ? t('follow.unfollow') : t('follow.followHint')}
      aria-pressed={saved}
      onClick={() => toggle(item)}
    >
      <Icon name={saved ? 'check' : 'plus'} size={16} />
      {saved ? t('follow.following') : t('follow.follow')}
    </button>
  )
}
