import { Trans } from 'react-i18next'
import { Link } from 'react-router'
import { ForYouTab } from '../components/library/PersonalSpace'
import { NetworkMark } from '../components/NetworkMark'
import { SmartSearch } from '../components/SmartSearch'
import { networkSearch } from '../networks/globalSource'
import type { Network } from '../networks'
import { t } from '../lib/i18n'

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
      <Trans i18nKey="home.networkStart" components={{ strong: <strong /> }} />
    </p>
    <ul className="chips" aria-label={t('home.shortcuts')}>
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

// A network's first tab (under its logo): «Siguiendo» with what you follow in it.
export const NetworkHomePage = ({ network }: { network: Network }) => (
  <>
    <ForYouTab networks={[network.id]} start={<NetworkStart network={network} />} />
    {network.homeFeed && <network.homeFeed />}
  </>
)
