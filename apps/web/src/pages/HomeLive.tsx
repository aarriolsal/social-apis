import { JsonLinks } from '../components/JsonLinks'
import { NetworkMark } from '../components/NetworkMark'
import { listNames, NETWORKS, type Network } from '../networks'
import { t } from '../lib/i18n'

// «Directos» of the home page: the lives on air of every network that shows them.
export const HomeLive = () => {
  const withLive = NETWORKS.filter((network): network is Network & Required<Pick<Network, 'live'>> => Boolean(network.live))
  const without = NETWORKS.filter((network) => !network.live)
  return (
    <>
      <div className="tab-toolbar">
        <span className="muted">
          {t('home.liveIn', { networks: listNames(withLive) })}
          {without.length > 0 && t('home.liveWithout', { count: without.length, networks: listNames(without) })}.
        </span>
      </div>
      {withLive.map(({ id, name, live }) => (
        <section key={id}>
          {withLive.length > 1 && (
            <h2 className="subsection-title">
              <NetworkMark network={{ id, name }} size={18} /> {name}
            </h2>
          )}
          {live && <live.Rooms />}
        </section>
      ))}
      <JsonLinks paths={withLive.map((network) => network.live.path)} />
    </>
  )
}
