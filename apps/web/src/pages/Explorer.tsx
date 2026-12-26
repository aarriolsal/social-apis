import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import type { ApiCatalog, ApiEndpoint } from '@social-apis/core'
import { Icon } from '../components/Icons'
import { JsonView } from '../components/JsonView'
import { NetworkMark } from '../components/NetworkMark'
import { ErrorState, Loading } from '../components/States'
import { apiGet } from '../lib/api'
import { useUpdateParams } from '../lib/useUpdateParams'
import { NETWORKS, networkById } from '../networks'
import { t } from '../lib/i18n'
import { localEndpoint } from '../lib/serverText'
import { isEndpointDisabled } from '../lib/config'
import { errorMessage } from '../lib/errors'

type Entry = { network: string; basePath: string; endpoint: ApiEndpoint }
type Result = { url: string; status: number; ms: number; bytes: number; type: string; text: string | null }
type Snippet = 'curl' | 'js' | 'python'

const entryId = (entry: Entry) => `${entry.network} ${entry.endpoint.method} ${entry.endpoint.path}`

const buildPath = (entry: Entry, values: Record<string, string>, raw: boolean) => {
  const path = entry.endpoint.path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(values[name] ?? ''))
  const query = new URLSearchParams()
  for (const param of entry.endpoint.params) {
    if (param.in === 'query' && values[param.name]) query.set(param.name, values[param.name])
  }
  if (raw) query.set('raw', '1')
  const search = query.toString()
  return `${entry.basePath}${path === '/' ? '' : path}${search ? `?${search}` : ''}`
}

const examples = (endpoint: ApiEndpoint) => Object.fromEntries(endpoint.params.map((param) => [param.name, param.example]))

const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

const snippet = (kind: Snippet, url: string) => {
  if (kind === 'curl') return `curl '${url}'`
  if (kind === 'js') return `const response = await fetch('${url}')\nconst data = await response.json()`
  return `import requests\n\ndata = requests.get('${url}').json()`
}

const SNIPPETS: { id: Snippet; label: string }[] = [
  { id: 'curl', label: 'curl' },
  { id: 'js', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
]

const STATUS_TEXT: Record<number, string> = {
  0: t('explorer.status.0'),
  200: t('explorer.status.200'),
  400: t('explorer.status.400'),
  401: t('explorer.status.401'),
  403: t('explorer.status.403'),
  404: t('explorer.status.404'),
  429: t('explorer.status.429'),
  500: t('explorer.status.500'),
  502: t('explorer.status.502'),
  503: t('explorer.status.503'),
}

const CopyButton = ({ text, label = t('explorer.copy') }: { text: string; label?: string }) => {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="text-button"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? t('explorer.copied') : label}
    </button>
  )
}

// The path with its :params highlighted (or, once given, their values).
const PathLine = ({ entry, values }: { entry: Entry; values?: Record<string, string> }) => (
  <code className="explorer-path">
    <span className="muted">{entry.basePath}</span>
    {entry.endpoint.path.split(/(:\w+)/).map((part, index) =>
      part.startsWith(':') ? (
        <span key={index} className="path-param">
          {values?.[part.slice(1)] || part}
        </span>
      ) : (
        part
      ),
    )}
  </code>
)

// What came back: the status in words, time and size; the JSON, or how to use it in code.
const Response = ({ result, url }: { result: Result | null; url: string }) => {
  const [view, setView] = useState<'body' | Snippet>('body')
  const ok = result ? result.status >= 200 && result.status < 300 : false
  return (
    <section className="explorer-card explorer-response">
      <div className="explorer-card-head">
        <div className="explorer-tabs" role="tablist" aria-label={t('explorer.view')}>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'body'}
            className={view === 'body' ? 'active' : undefined}
            onClick={() => setView('body')}
          >
            {t('explorer.response')}
          </button>
          {SNIPPETS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={view === item.id}
              className={view === item.id ? 'active' : undefined}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {view === 'body' && result && (
          <span className="explorer-result-meta">
            <span className={ok ? 'status ok' : 'status error'}>
              {result.status || ''} {STATUS_TEXT[result.status] ?? (ok ? t('explorer.ok') : t('explorer.error'))}
            </span>
            <span className="muted">
              {result.ms} ms · {formatBytes(result.bytes)}
            </span>
          </span>
        )}
        <span className="explorer-card-actions">
          {view === 'body' && result?.text != null && <CopyButton text={result.text} />}
          {view === 'body' && result && (
            <a href={result.url} target="_blank" rel="noreferrer" className="text-button">
              <Icon name="external" size={14} /> {t('explorer.open')}
            </a>
          )}
          {view !== 'body' && <CopyButton text={snippet(view, url)} />}
        </span>
      </div>
      {view !== 'body' ? (
        <pre className="snippet">{snippet(view, url)}</pre>
      ) : !result ? (
        <div className="explorer-empty">
          <Icon name="play" size={22} />
          <p>
            {t('explorer.emptyBefore')}
            <strong>{t('explorer.send')}</strong>
            {t('explorer.emptyAfter')}
          </p>
        </div>
      ) : result.text != null ? (
        <JsonView text={result.text} />
      ) : (
        <p className="hint">{t('explorer.notJson', { type: result.type || t('explorer.binary') })}</p>
      )}
    </section>
  )
}

const EndpointConsole = ({ entry }: { entry: Entry }) => {
  const { endpoint } = entry
  const network = networkById(entry.network)!
  const [values, setValues] = useState(() => examples(endpoint))
  const [raw, setRaw] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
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
    const started = performance.now()
    try {
      const response = await fetch(path)
      const type = response.headers.get('content-type')?.split(';')[0] ?? ''
      const buffer = await response.arrayBuffer()
      let text: string | null = null
      if (type.includes('json') || type.startsWith('text/')) {
        text = new TextDecoder().decode(buffer)
        try {
          text = JSON.stringify(JSON.parse(text), null, 2)
        } catch {
          // Not JSON: shown as it came.
        }
      }
      setResult({ url: path, status: response.status, ms: Math.round(performance.now() - started), bytes: buffer.byteLength, type, text })
    } catch (error) {
      setResult({ url: path, status: 0, ms: Math.round(performance.now() - started), bytes: 0, type: '', text: String(error) })
    } finally {
      setPending(false)
    }
  }

  const field = (param: ApiEndpoint['params'][number]) => (
    <label key={param.name} className="explorer-field">
      <span className="explorer-field-label">
        {param.description || param.name}
        {param.in === 'path' && <span className="explorer-required">{t('explorer.required')}</span>}
      </span>
      <input
        value={values[param.name] ?? ''}
        onChange={(event) => setValues((current) => ({ ...current, [param.name]: event.target.value }))}
        placeholder={param.example || '—'}
        required={param.in === 'path'}
      />
      <code className="explorer-field-name">{param.name}</code>
    </label>
  )

  return (
    <div className="explorer-main" style={{ '--network': network.color } as CSSProperties}>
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
        <div className="explorer-send">
          <div className="explorer-url">
            <span className="method">{endpoint.method}</span>
            <code title={url}>{path}</code>
            <CopyButton text={url} label={t('explorer.copyUrl')} />
          </div>
          <button type="submit" className="primary-button" disabled={pending || missing}>
            <Icon name="play" size={14} filled /> {pending ? t('explorer.sending') : t('explorer.send')}
          </button>
        </div>
        <small className="muted explorer-shortcut">{missing ? t('explorer.missing') : t('explorer.shortcut')}</small>
      </form>

      {pending && !result ? <Loading rows={2} /> : <Response result={result} url={url} />}
    </div>
  )
}

// Every endpoint of every network, to read about and try: pick a network (or search them
// all), pick what you want and send it.
export const ExplorerPage = () => {
  const [params, update] = useUpdateParams()
  const [catalogs, setCatalogs] = useState<Record<string, ApiCatalog> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    Promise.all(NETWORKS.map(async (network) => [network.id, await apiGet<ApiCatalog>(network.apiBase)] as const))
      .then((loaded) => setCatalogs(Object.fromEntries(loaded)))
      .catch((caught: unknown) => setError(errorMessage(caught)))
  }, [])

  const networkId = NETWORKS.some((network) => network.id === params.get('network')) ? params.get('network')! : (NETWORKS[0]?.id ?? '')
  const all = useMemo<Entry[]>(
    () =>
      catalogs
        ? NETWORKS.flatMap((network) =>
            (catalogs[network.id]?.endpoints ?? []).map((endpoint) => ({
              network: network.id,
              basePath: catalogs[network.id].basePath,
              endpoint: localEndpoint(endpoint),
            })),
          )
        : [],
    [catalogs],
  )
  const words = filter.trim().toLowerCase()
  // Searching looks in every network; otherwise, the chosen one.
  const visible = words
    ? all.filter((entry) =>
        `${entry.network} ${entry.endpoint.path} ${entry.endpoint.summary} ${entry.endpoint.group}`.toLowerCase().includes(words),
      )
    : all.filter((entry) => entry.network === networkId)
  const groups = [...new Set(visible.map((entry) => (words ? `${entry.network}\u0000${entry.endpoint.group}` : entry.endpoint.group)))]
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
        <div className="explorer-networks" role="tablist" aria-label={t('explorer.network')}>
          {NETWORKS.map((network) => (
            <button
              key={network.id}
              type="button"
              role="tab"
              aria-selected={!words && network.id === networkId}
              className={!words && network.id === networkId ? 'explorer-network active' : 'explorer-network'}
              style={{ '--network': network.color } as CSSProperties}
              onClick={() => {
                setFilter('')
                update({ network: network.id, endpoint: null })
              }}
            >
              <NetworkMark network={network} size={18} />
              {network.name}
              {catalogs && <small>{count(network.id)}</small>}
            </button>
          ))}
        </div>
      </header>

      <div className="explorer-body">
        <aside className="explorer-nav">
          {!catalogs ? (
            <Loading rows={4} />
          ) : (
            <nav className="explorer-list" aria-label={t('explorer.endpoints')}>
              {groups.map((group) => {
                const [groupNetwork, groupName] = words ? group.split('\u0000') : [networkId, group]
                const items = visible.filter((entry) => entry.network === groupNetwork && entry.endpoint.group === groupName)
                const network = networkById(groupNetwork)
                return (
                  <section key={group}>
                    <p className="explorer-group">
                      {words && network && <NetworkMark network={network} size={14} />}
                      {groupName}
                      <span>{items.length}</span>
                    </p>
                    {items.map((entry) => (
                      <button
                        key={entryId(entry)}
                        type="button"
                        className={selected && entryId(selected) === entryId(entry) ? 'explorer-item active' : 'explorer-item'}
                        aria-current={selected && entryId(selected) === entryId(entry) ? 'true' : undefined}
                        style={{ '--network': networkById(entry.network)?.color } as CSSProperties}
                        onClick={() => update({ network: entry.network, endpoint: entryId(entry) })}
                      >
                        <strong>
                          {entry.endpoint.summary}
                          {isEndpointDisabled(entry.network, entry.endpoint.path) && (
                            <span className="account-badge warn">{t('explorer.disabled')}</span>
                          )}
                        </strong>
                        <code>{entry.endpoint.path}</code>
                      </button>
                    ))}
                  </section>
                )
              })}
              {!visible.length && <p className="hint">{t('explorer.noMatch', { filter })}</p>}
            </nav>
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
