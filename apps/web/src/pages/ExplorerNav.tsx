// The explorer's ways to an endpoint: a tab per network, and the list of endpoints by group
// (of the network chosen, or of every network when searching).
import { NetworkMark } from '../components/NetworkMark'
import { isEndpointDisabled } from '../lib/config'
import { entryId, type ExplorerEntry } from '../lib/explorer'
import { t } from '../lib/i18n'
import { networkById, visibleNetworks } from '../networks/registry'

// `current` null while searching (no network is the chosen one); `count` once the catalogs are in.
export const NetworkTabs = ({
  current,
  count,
  onSelect,
}: {
  current: string | null
  count: ((id: string) => number) | undefined
  onSelect: (id: string) => void
}) => (
  <div className="explorer-networks" role="tablist" aria-label={t('explorer.network')}>
    {visibleNetworks().map((network) => (
      <button
        key={network.id}
        type="button"
        role="tab"
        aria-selected={network.id === current}
        className={network.id === current ? 'explorer-network active' : 'explorer-network'}
        style={{ '--network': network.color }}
        onClick={() => onSelect(network.id)}
      >
        <NetworkMark network={network} size={18} />
        {network.name}
        {count && <small>{count(network.id)}</small>}
      </button>
    ))}
  </div>
)

const EndpointItem = ({ entry, active, onSelect }: { entry: ExplorerEntry; active: boolean; onSelect: () => void }) => (
  <button
    type="button"
    className={active ? 'explorer-item active' : 'explorer-item'}
    aria-current={active ? 'true' : undefined}
    style={{ '--network': networkById(entry.network)?.color }}
    onClick={onSelect}
  >
    <strong>
      {entry.endpoint.summary}
      {isEndpointDisabled(entry.network, entry.endpoint.path) && <span className="account-badge warn">{t('explorer.disabled')}</span>}
    </strong>
    <code>{entry.endpoint.path}</code>
  </button>
)

// While searching, a group is «network\0group», so the same group of two networks stays apart.
export const EndpointNav = ({
  groups,
  visible,
  searching,
  networkId,
  selectedId,
  filter,
  onSelect,
}: {
  groups: string[]
  visible: ExplorerEntry[]
  searching: boolean
  networkId: string
  selectedId: string | undefined
  filter: string
  onSelect: (entry: ExplorerEntry) => void
}) => (
  <nav className="explorer-list" aria-label={t('explorer.endpoints')}>
    {groups.map((group) => {
      const [groupNetwork, groupName] = searching ? group.split('\u0000') : [networkId, group]
      const items = visible.filter((entry) => entry.network === groupNetwork && entry.endpoint.group === groupName)
      const network = networkById(groupNetwork)
      return (
        <section key={group}>
          <p className="explorer-group">
            {searching && network && <NetworkMark network={network} size={14} />}
            {groupName}
            <span>{items.length}</span>
          </p>
          {items.map((entry) => (
            <EndpointItem key={entryId(entry)} entry={entry} active={selectedId === entryId(entry)} onSelect={() => onSelect(entry)} />
          ))}
        </section>
      )
    })}
    {!visible.length && <p className="hint">{t('explorer.noMatch', { filter })}</p>}
  </nav>
)
