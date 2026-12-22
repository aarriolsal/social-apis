import { Link } from 'react-router'
import { ForYouTab, ProfileTab } from '../components/library/PersonalSpace'
import { NetworkMark } from '../components/NetworkMark'
import { SmartSearch } from '../components/SmartSearch'
import { networkSearch } from '../app/globalSource'
import type { Network } from '../networks'

// A network's home while nothing of it is followed: its name, its big search box, how to
// start following, and shortcuts to try.
const NetworkStart = ({ network }: { network: Network }) => (
  <div className="network-start">
    <h1 className="network-start-title">
      <NetworkMark network={network} size={44} />
      {network.name}
    </h1>
    <SmartSearch source={networkSearch(network)} size="large" autoFocus />
    <p className="muted">
      Pulsa <strong>Seguir</strong> en un perfil, tema, lugar o comunidad: aquí verás lo último que publica.
    </p>
    <ul className="chips" aria-label="Atajos">
      {network.examples.map((example) => (
        <li key={example.to}>
          <Link to={example.to} className="chip">
            {example.label}
          </Link>
        </li>
      ))}
    </ul>
  </div>
)

// A network's first tab (under its logo): «Para ti» with what you follow in it.
export const NetworkHomePage = ({ network }: { network: Network }) => (
  <ForYouTab networks={[network.id]} start={<NetworkStart network={network} />} />
)

// A network's «Perfil» tab: what you follow in it and what you opened.
export const NetworkProfilePage = ({ network }: { network: Network }) => <ProfileTab networks={[network.id]} />
