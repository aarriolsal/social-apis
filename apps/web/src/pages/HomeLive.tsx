import { JsonLinks } from '../components/JsonLinks'
import { NetworkMark } from '../components/NetworkMark'
import { listNames, NETWORKS } from '../networks'

// «Directos» of the home page: the lives on air of every network that shows them.
export const HomeLive = () => {
  const withLive = NETWORKS.filter((network) => network.live)
  const without = NETWORKS.filter((network) => !network.live)
  return (
    <>
      <div className="tab-toolbar">
        <span className="muted">
          Directos en emisión de {listNames(withLive)}
          {without.length > 0 && ` (${listNames(without)} no los ${without.length === 1 ? 'enseña' : 'enseñan'} sin cuenta)`}.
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
      <JsonLinks paths={withLive.map((network) => network.live!.path)} />
    </>
  )
}
