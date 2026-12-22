import { Link } from 'react-router'
import { networkSearch } from '../lib/globalSource'
import { SmartSearch } from './SmartSearch'

// A network's «Para ti» while nothing of it is followed: its big search box, how to start
// following, and shortcuts to try.
export const NetworkStart = ({ network, examples }: { network: string; examples: { to: string; label: string }[] }) => {
  const search = networkSearch(network)
  return (
    <div className="network-start">
      {search && <SmartSearch source={search} size="large" autoFocus />}
      <p className="muted">
        Pulsa <strong>Seguir</strong> en un perfil, tema, lugar o comunidad: aquí verás lo último que publica.
      </p>
      <ul className="chips" aria-label="Atajos">
        {examples.map((example) => (
          <li key={example.to}>
            <Link to={example.to} className="chip">
              {example.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
