import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { networkSearch } from '../lib/globalSource'
import { SmartSearch } from './SmartSearch'

// The top of a network's home: what can be done there, its search box and some examples.
export const NetworkHero = ({
  network,
  examples,
  children,
}: {
  network: string
  examples: { to: string; label: string }[]
  children: ReactNode
}) => {
  const source = networkSearch(network)
  return (
    <section className="home-hero compact">
      <p className="muted">{children}</p>
      {source && <SmartSearch source={source} size="large" autoFocus />}
      <ul className="chips examples" aria-label="Ejemplos">
        {examples.map((example) => (
          <li key={example.to}>
            <Link to={example.to} className="chip">
              {example.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
