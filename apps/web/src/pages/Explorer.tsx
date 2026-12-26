import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ApiCatalog, ApiEndpoint } from '@social-apis/core'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { ErrorState, Loading } from '../components/States'
import { apiGet, apiRaw, type RawAnswer } from '../lib/api'
import { useUpdateParams } from '../lib/useUpdateParams'
import { NETWORKS, networkById, type Network } from '../networks'
import { t } from '../lib/i18n'
import { localEndpoint } from '../lib/serverText'
import { isEndpointDisabled } from '../lib/config'
import { errorMessage } from '../lib/errors'
import { buildPath, entryId, examples, type ExplorerEntry } from '../lib/explorer'
import { CopyButton } from '../components/CopyButton'
import { PathLine } from './ExplorerPath'
import { ExplorerResponse } from './ExplorerResponse'
import { EndpointNav, NetworkTabs } from './ExplorerNav'

type Param = ApiEndpoint['params'][number]

// One of an endpoint's parameters: what it is, whether it's needed, and its name in the URL.
const ParamField = ({ param, value, onChange }: { param: Param; value: string; onChange: (value: string) => void }) => (
  <label className="explorer-field">
    <span className="explorer-field-label">
      {param.description || param.name}
      {param.in === 'path' && <span className="explorer-required">{t('explorer.required')}</span>}
    </span>
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={param.example || '—'}
      required={param.in === 'path'}
    />
    <code className="explorer-field-name">{param.name}</code>
  </label>
)

// Where the endpoint is, what it does, whether it's turned off and its path.
const ConsoleHead = ({ entry, network }: { entry: ExplorerEntry; network: Network }) => {
  const { endpoint } = entry
  return (
    <header className="explorer-head">
      <p className="explorer-crumbs">
        <NetworkMark network={network} size={16} /> {network.name} <Icon name="chevron" size={12} /> {endpoint.group}
      </p>
      <h1>{endpoint.summary}</h1>
      {isEndpointDisabled(entry.network, endpoint.path) && (
        <p className="account-badge warn explorer-disabled" role="note">
          {t('explorer.disabledHint')}
        </p>
      )}
      <p className="explorer-endpoint">
        <span className="method">{endpoint.method}</span>
        <PathLine entry={entry} />
      </p>
    </header>
  )
}

// The URL it will ask for (to copy) and the button to send it.
const SendBar = ({
  method,
  path,
  url,
  pending,
  missing,
}: {
  method: string
  path: string
  url: string
  pending: boolean
  missing: boolean
}) => (
  <>
    <div className="explorer-send">
      <div className="explorer-url">
        <span className="method">{method}</span>
        <code title={url}>{path}</code>
        <CopyButton text={url} label={t('explorer.copyUrl')} />
      </div>
      <button type="submit" className="primary-button" disabled={pending || missing}>
        <Icon name="play" size={14} filled /> {pending ? t('explorer.sending') : t('explorer.send')}
      </button>
    </div>
    <small className="muted explorer-shortcut">{missing ? t('explorer.missing') : t('explorer.shortcut')}</small>
  </>
)

const EndpointConsole = ({ entry }: { entry: ExplorerEntry }) => {
  const { endpoint } = entry
  const network = networkById(entry.network)
  const [values, setValues] = useState(() => examples(endpoint))
  const [raw, setRaw] = useState(false)
  const [result, setResult] = useState<RawAnswer | null>(null)
  const [pending, setPending] = useState(false)
  const path = buildPath(entry, values, raw)
  const url = `${window.location.origin}${path}`
  const missing = endpoint.params.some((param) => param.in === 'path' && !values[param.name])
  const required = endpoint.params.filter((param) => param.in === 'path')
  const optional = endpoint.params.filter((param) => param.in !== 'path')

  const send = async (event?: FormEvent) => {
    event?.preventDefault()
    if (missing || pending) return
    setPending(true)
    setResult(await apiRaw(path))
    setPending(false)
  }

  const field = (param: Param) => (
    <ParamField
      key={param.name}
      param={param}
      value={values[param.name] ?? ''}
      onChange={(value) => setValues((current) => ({ ...current, [param.name]: value }))}
    />
  )

  if (!network) return null
  return (
    <div className="explorer-main" style={{ '--network': network.color }}>
      <ConsoleHead entry={entry} network={network} />

      <form
        className="explorer-card"
        onSubmit={(event) => void send(event)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void send()
        }}
      >
        <div className="explorer-card-head">
          <h2>{t('explorer.tryIt')}</h2>
          {endpoint.raw && (
            <label className="explorer-switch" title={t('explorer.rawHint')}>
              <input type="checkbox" checked={raw} onChange={(event) => setRaw(event.target.checked)} />
              <span aria-hidden="true" />
              {t('explorer.raw')}
            </label>
          )}
        </div>
        {endpoint.params.length ? (
          <div className="explorer-fields">
            {required.map(field)}
            {optional.length > 0 && required.length > 0 && <p className="explorer-fields-title">{t('explorer.optional')}</p>}
            {optional.map(field)}
          </div>
        ) : (
          <p className="muted explorer-noparams">{t('explorer.noParams')}</p>
        )}
        <SendBar method={endpoint.method} path={path} url={url} pending={pending} missing={missing} />
      </form>

      {pending && !result ? <Loading rows={2} /> : <ExplorerResponse result={result} url={url} />}
    </div>
  )
}

// Every network's catalog of endpoints, read once.
const useCatalogs = () => {
  const [catalogs, setCatalogs] = useState<Record<string, ApiCatalog> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    Promise.all(NETWORKS.map(async (network) => [network.id, await apiGet<ApiCatalog>(network.apiBase)] as const))
      .then((loaded) => setCatalogs(Object.fromEntries(loaded)))
      .catch((caught: unknown) => setError(errorMessage(caught)))
  }, [])
  return { catalogs, error }
}

// Every endpoint of every network, in the networks' order.
const entriesOf = (catalogs: Record<string, ApiCatalog> | null): ExplorerEntry[] =>
  catalogs
    ? NETWORKS.flatMap((network) =>
        (catalogs[network.id]?.endpoints ?? []).map((endpoint) => ({
          network: network.id,
          basePath: catalogs[network.id].basePath,
          endpoint: localEndpoint(endpoint),
        })),
      )
    : []

// The network in the URL, if it's one of them; else the first.
const networkOf = (wanted: string | null) =>
  wanted && NETWORKS.some((network) => network.id === wanted) ? wanted : (NETWORKS[0]?.id ?? '')

// Searching looks in every network (and keeps each network's groups apart); otherwise, the chosen one.
const shownOf = (all: ExplorerEntry[], words: string, networkId: string) => {
  const visible = words
    ? all.filter((entry) =>
        `${entry.network} ${entry.endpoint.path} ${entry.endpoint.summary} ${entry.endpoint.group}`.toLowerCase().includes(words),
      )
    : all.filter((entry) => entry.network === networkId)
  const groups = [...new Set(visible.map((entry) => (words ? `${entry.network}\u0000${entry.endpoint.group}` : entry.endpoint.group)))]
  return { visible, groups }
}

// Every endpoint of every network, to read about and try: pick a network (or search them
// all), pick what you want and send it.
export const ExplorerPage = () => {
  const [params, update] = useUpdateParams()
  const { catalogs, error } = useCatalogs()
  const [filter, setFilter] = useState('')

  const networkId = networkOf(params.get('network'))
  const all = useMemo(() => entriesOf(catalogs), [catalogs])
  const words = filter.trim().toLowerCase()
  const { visible, groups } = shownOf(all, words, networkId)
  const selected =
    all.find((entry) => entryId(entry) === params.get('endpoint')) ?? all.find((entry) => entry.network === networkId) ?? undefined
  const count = (id: string) => catalogs?.[id]?.endpoints.length ?? 0
  const selectedId = selected && entryId(selected)

  useEffect(() => {
    document.querySelector('.explorer-item.active')?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, words])

  if (error) return <ErrorState status={0} message={error} />

  return (
    <div className="explorer wide">
      <header className="explorer-top">
        <div>
          <h1>{t('explorer.title')}</h1>
          <p className="muted">
            {all.length ? t('explorer.count', { endpoints: all.length, networks: NETWORKS.length }) : ''} {t('explorer.intro')}
          </p>
        </div>
        <label className="explorer-search">
          <Icon name="search" size={16} />
          <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t('explorer.placeholder')} />
          {filter && (
            <button type="button" className="icon-button" aria-label={t('explorer.clearSearch')} onClick={() => setFilter('')}>
              <Icon name="close" size={14} />
            </button>
          )}
        </label>
        <NetworkTabs
          current={words ? null : networkId}
          count={catalogs ? count : undefined}
          onSelect={(id) => {
            setFilter('')
            update({ network: id, endpoint: null })
          }}
        />
      </header>

      <div className="explorer-body">
        <aside className="explorer-nav">
          {!catalogs ? (
            <Loading rows={4} />
          ) : (
            <EndpointNav
              groups={groups}
              visible={visible}
              searching={Boolean(words)}
              networkId={networkId}
              selectedId={selectedId}
              filter={filter}
              onSelect={(entry) => update({ network: entry.network, endpoint: entryId(entry) })}
            />
          )}
        </aside>
        {selected ? (
          <EndpointConsole key={entryId(selected)} entry={selected} />
        ) : (
          catalogs && <p className="empty">{t('explorer.choose')}</p>
        )}
      </div>
    </div>
  )
}
