import { useState, type CSSProperties } from 'react'
import { ConfirmDialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { Switch } from '../components/Switch'
import { ADMIN_PATH, adminApi, type AdminNetwork } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { t } from '../lib/i18n'
import { serverText } from '../lib/serverText'
import { anyNetworkById } from '../networks'

const SERVICE_TONE = { ok: 'ok', in_process: 'ok', down: 'danger' } as const

const NetworkCard = ({ network, onChange }: { network: AdminNetwork; onChange: () => void }) => {
  const definition = anyNetworkById(network.id)
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const on = network.endpoints.filter((endpoint) => endpoint.enabled).length
  const groups = [...new Set(network.endpoints.map((endpoint) => endpoint.group))]

  const send = (path: string, body: unknown) =>
    apiSend('PUT', path, body)
      .then(() => setError(null))
      .catch((caught: ApiError) => setError(caught.message))
      .finally(onChange)
  const setNetwork = (enabled: boolean) => void send(adminApi.network(network.id), { enabled })
  const setEndpoint = (path: string, enabled: boolean) => void send(adminApi.endpoints(network.id), { path, enabled })

  return (
    <section
      className={network.enabled ? 'admin-network' : 'admin-network off'}
      style={{ '--network': definition?.color } as CSSProperties}
    >
      <header className="admin-network-head">
        <span className="admin-network-name">
          {definition && <NetworkMark network={definition} size={24} />}
          <strong>{definition?.name ?? network.id}</strong>
        </span>
        <span className={`account-badge ${SERVICE_TONE[network.service]}`}>{t(`admin.service.${network.service}`)}</span>
        <span className="muted admin-network-count">{t('admin.endpointsOn', { on, total: network.endpoints.length })}</span>
        <Switch
          checked={network.enabled}
          onChange={() => (network.enabled ? setConfirming(true) : setNetwork(true))}
          label={t('admin.networkSwitch', { name: definition?.name ?? network.id })}
        >
          {network.enabled ? t('admin.on') : t('admin.off')}
        </Switch>
      </header>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="link-button admin-network-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="chevron" size={14} /> {open ? t('admin.hideEndpoints') : t('admin.showEndpoints')}
      </button>
      {open &&
        groups.map((group) => (
          <div key={group} className="admin-endpoints">
            <p className="admin-endpoints-group">{serverText(group)}</p>
            <ul>
              {network.endpoints
                .filter((endpoint) => endpoint.group === group)
                .map((endpoint) => (
                  <li key={endpoint.path}>
                    <span className="admin-endpoint-text">
                      <span>{serverText(endpoint.summary)}</span>
                      <code>{endpoint.path}</code>
                    </span>
                    <Switch
                      checked={endpoint.enabled}
                      disabled={!network.enabled}
                      onChange={() => setEndpoint(endpoint.path, !endpoint.enabled)}
                      label={t('admin.endpointSwitch', { path: endpoint.path })}
                    />
                  </li>
                ))}
            </ul>
          </div>
        ))}
      <ConfirmDialog
        open={confirming}
        title={t('admin.disableNetwork', { name: definition?.name ?? network.id })}
        confirmLabel={t('admin.disable')}
        danger
        onConfirm={() => setNetwork(false)}
        onCancel={() => setConfirming(false)}
      >
        <p>{t('admin.disableNetworkHint')}</p>
      </ConfirmDialog>
    </section>
  )
}

// «Redes»: turning networks, or some of their endpoints, off and on. What's off answers 503,
// the collection skips it and the app hides it (the menu, after reloading).
export const NetworksTab = () => {
  const first = useApi<{ networks: AdminNetwork[] }>(adminApi.networks())
  const [fresh, setFresh] = useState<AdminNetwork[] | null>(null)
  // After a change: read again, keeping what's open on screen.
  const reload = () => {
    invalidate(ADMIN_PATH)
    void apiGet<{ networks: AdminNetwork[] }>(adminApi.networks())
      .then((data) => setFresh(data.networks))
      .catch(() => undefined)
  }
  return (
    <div className="admin-networks">
      <p className="muted">{t('admin.networksIntro')}</p>
      <Async state={first} rows={3}>
        {(data) => (fresh ?? data.networks).map((network) => <NetworkCard key={network.id} network={network} onChange={reload} />)}
      </Async>
    </div>
  )
}
