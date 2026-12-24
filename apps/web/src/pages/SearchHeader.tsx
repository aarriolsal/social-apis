import type { CSSProperties, ReactNode } from 'react'

// The head of a search page: what was searched, big and in italics, and where.
export const SearchHeader = ({ query, where, color, children }: { query: string; where: string; color?: string; children?: ReactNode }) => (
  <header className="search-header" style={color ? ({ '--network': color } as CSSProperties) : undefined}>
    <div className="search-hero">
      <div className="search-hero-text">
        <p className="search-hero-eyebrow">Resultados de búsqueda</p>
        <h1>
          <em>{query}</em>
        </h1>
        <p className="muted">{where}</p>
      </div>
    </div>
    {children}
  </header>
)
