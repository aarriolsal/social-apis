import type { ReactNode } from 'react'
import { useFavorites, type LibraryItem } from '../../lib/library'

// Saved items of a network; each network decides how a card looks and what it loads.
export const FavoritesGrid = ({
  network,
  renderCard,
  emptyHint,
}: {
  network: string
  renderCard: (item: LibraryItem) => ReactNode
  emptyHint: ReactNode
}) => {
  const { items } = useFavorites(network)

  return (
    <section className="home-section">
      <div className="section-head">
        <h2>Favoritos</h2>
        {items.length > 0 && <span className="muted">{items.length}</span>}
      </div>
      {items.length === 0 ? (
        <div className="hint">{emptyHint}</div>
      ) : (
        <div className="favorites-grid">
          {items.map((item) => (
            <div key={`${item.kind}:${item.key}`}>{renderCard(item)}</div>
          ))}
        </div>
      )}
    </section>
  )
}
