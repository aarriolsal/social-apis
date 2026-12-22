import { useFavorites, type LibraryItem } from '../../lib/library'
import { Icon } from '../Icons'

export const FavoriteButton = ({ network, item }: { network: string; item: Omit<LibraryItem, 'at'> }) => {
  const { isFavorite, toggle } = useFavorites(network)
  const saved = isFavorite(item)

  return (
    <button
      type="button"
      className={saved ? 'favorite-button saved' : 'favorite-button'}
      aria-pressed={saved}
      onClick={() => toggle(item)}
    >
      <Icon name="star" size={16} filled={saved} />
      {saved ? 'En favoritos' : 'Añadir a favoritos'}
    </button>
  )
}
