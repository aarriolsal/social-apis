import { useFollowing, type LibraryItem } from '../lib/library'
import { Icon } from './Icons'

// Follow a profile, tag, place or community: it shows up in «Seguidos» and its posts in «Siguiendo».
export const FollowButton = ({ network, item }: { network: string; item: Omit<LibraryItem, 'at'> }) => {
  const { isFollowing, toggle } = useFollowing(network)
  const saved = isFollowing(item)

  return (
    <button
      type="button"
      className={saved ? 'favorite-button saved' : 'favorite-button'}
      title={saved ? 'Dejar de seguir' : 'Ver sus novedades en «Siguiendo»'}
      aria-pressed={saved}
      onClick={() => toggle(item)}
    >
      <Icon name={saved ? 'check' : 'plus'} size={16} />
      {saved ? 'Siguiendo' : 'Seguir'}
    </button>
  )
}
