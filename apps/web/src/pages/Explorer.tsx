import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import type { ApiCatalog, ApiEndpoint } from '@social-apis/core'
import { Icon } from '../components/Icons'
import { JsonView } from '../components/JsonView'
import { NetworkMark } from '../components/NetworkMark'
import { ErrorState, Loading } from '../components/States'
import { apiGet } from '../lib/api'
import { NETWORKS, networkById } from '../networks'

const WITH_API = NETWORKS.filter((network) => network.enabled && network.apiBase)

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
  if (kind === 'curl') return `curl -b 'sa_session=<tu sesión>' '${url}'`
  if (kind === 'js') return `const response = await fetch('${url}', { credentials: 'include' })\nconst data = await response.json()`
  return `import requests\n\ndata = requests.get(\n    '${url}',\n    cookies={'sa_session': '<tu sesión>'},\n).json()`
}

const SNIPPETS: { id: Snippet; label: string }[] = [
  { id: 'curl', label: 'curl' },
  { id: 'js', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
]

const CopyButton = ({ text, label = 'Copiar' }: { text: string; label?: string }) => {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="text-button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }
    >
      <Icon name="copy" size={14} /> {copied ? 'Copiado' : label}
    </button>
  )
}

// The path with its :params highlighted.
const PathLine = ({ entry }: { entry: Entry }) => (
  <code className="console-path">
    <span className="muted">{entry.basePath}</span>
    {entry.endpoint.path.split(/(:\w+)/).map((part, index) =>
      part.startsWith(':') ? (
        <span key={index} className="path-param">
          {part}
        </span>
      ) : (
        part
      ),
    )}
  </code>
)

const Response = ({ result }: { result: Result }) => {
  const ok = result.status >= 200 && result.status < 300
  return (
    <section className="console-card">
      <div className="console-card-head">
        <h3>Respuesta</h3>
        <span className={ok ? 'status ok' : 'status error'}>{result.status || 'Sin conexión'}</span>
        <span className="muted">
          {result.ms} ms · {formatBytes(result.bytes)}
          {result.type ? ` · ${result.type}` : ''}
        </span>
        <span className="console-card-actions">
          {result.text != null && <CopyButton text={result.text} />}
          <a href={result.url} target="_blank" rel="noreferrer" className="text-button">
            <Icon name="external" size={14} /> Abrir
          </a>
        </span>
      </div>
      {result.text != null ? (
        <JsonView text={result.text} />
      ) : (
        <p className="hint">La respuesta no es JSON ({result.type || 'binaria'}): ábrela para verla.</p>
      )}
    </section>
  )
}

const EndpointConsole = ({ entry }: { entry: Entry }) => {
  const { endpoint } = entry
  const network = networkById(entry.network)!
  const [values, setValues] = useState(() => examples(endpoint))
  const [raw, setRaw] = useState(false)
  const [kind, setKind] = useState<Snippet>('curl')
  const [result, setResult] = useState<Result | null>(null)
  const [pending, setPending] = useState(false)
  const path = buildPath(entry, values, raw)
  const url = `${window.location.origin}${path}`
  const missing = endpoint.params.some((param) => param.in === 'path' && !values[param.name])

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

  return (
    <div className="console-main">
      <header className="console-header">
        <p className="console-crumbs">
          <NetworkMark network={network} size={18} /> {network.name} <Icon name="chevron" size={12} /> {endpoint.group}
        </p>
        <h1>{endpoint.summary}</h1>
        <p className="console-endpoint">
          <span className="method">{endpoint.method}</span>
          <PathLine entry={entry} />
        </p>
      </header>

      <form
        className="console-card"
        onSubmit={send}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void send()
        }}
      >
        <div className="console-card-head">
          <h3>Parámetros</h3>
        </div>
        {endpoint.params.length ? (
          <div className="param-table">
            {endpoint.params.map((param) => (
              <label key={param.name} className="param-row">
                <span className="param-name">
                  <code>{param.name}</code>
                  <small className={param.in === 'path' ? 'param-tag required' : 'param-tag'}>
                    {param.in === 'path' ? 'obligatorio' : 'opcional'}
                  </small>
                </span>
                <span className="param-input">
                  <input
                    value={values[param.name] ?? ''}
                    onChange={(event) => setValues((current) => ({ ...current, [param.name]: event.target.value }))}
                    placeholder={param.example || '—'}
                  />
                  <small className="muted">{param.description}</small>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="hint">Sin parámetros.</p>
        )}
        {endpoint.raw && (
          <label className="checkbox">
            <input type="checkbox" checked={raw} onChange={(event) => setRaw(event.target.checked)} />
            Respuesta original de la red, sin transformar (<code>raw=1</code>)
          </label>
        )}

        <div className="console-request">
          <div className="snippet-tabs" role="tablist">
            {SNIPPETS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={kind === item.id}
                className={kind === item.id ? 'snippet-tab active' : 'snippet-tab'}
                onClick={() => setKind(item.id)}
              >
                {item.label}
              </button>
            ))}
            <span className="snippet-copy">
              <CopyButton text={snippet(kind, url)} />
            </span>
          </div>
          <pre className="snippet">{snippet(kind, url)}</pre>
          <p className="muted snippet-note">
            Fuera de esta web, las llamadas necesitan la cookie de sesión de la app (<code>sa_session</code>).
          </p>
        </div>

        <div className="console-actions">
          <button type="submit" className="primary-button" disabled={pending || missing}>
            <Icon name="play" size={14} filled /> {pending ? 'Enviando…' : 'Enviar'}
          </button>
          <small className="muted">o Ctrl + Enter</small>
          <span className="console-actions-end">
            <CopyButton text={url} label="Copiar URL" />
          </span>
        </div>
      </form>

      {pending && !result && <Loading rows={2} />}
      {result && <Response result={result} />}
    </div>
  )
}

// Every endpoint of every network, to read about and try.
export const ExplorerPage = () => {
  const [params, setParams] = useSearchParams()
  const [catalogs, setCatalogs] = useState<Record<string, ApiCatalog> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    Promise.all(WITH_API.map(async (network) => [network.id, await apiGet<ApiCatalog>(network.apiBase!)] as const))
      .then((loaded) => setCatalogs(Object.fromEntries(loaded)))
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : String(caught)))
  }, [])

  const networkId = WITH_API.some((network) => network.id === params.get('network')) ? params.get('network')! : WITH_API[0].id
  const entries = useMemo<Entry[]>(() => {
    const catalog = catalogs?.[networkId]
    return catalog ? catalog.endpoints.map((endpoint) => ({ network: networkId, basePath: catalog.basePath, endpoint })) : []
  }, [catalogs, networkId])

  const words = filter.trim().toLowerCase()
  const visible = words
    ? entries.filter((entry) => `${entry.endpoint.path} ${entry.endpoint.summary} ${entry.endpoint.group}`.toLowerCase().includes(words))
    : entries
  const groups = [...new Set(visible.map((entry) => entry.endpoint.group))]
  const selected = entries.find((entry) => entryId(entry) === params.get('endpoint')) ?? entries[0]

  const update = (change: Record<string, string | null>) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        for (const [key, value] of Object.entries(change)) {
          if (value == null) next.delete(key)
          else next.set(key, value)
        }
        return next
      },
      { replace: true },
    )

  if (error) return <ErrorState status={0} message={error} />

  return (
    <div className="console wide">
      <aside className="console-nav">
        <div className="console-networks" role="tablist" aria-label="Red">
          {WITH_API.map((network) => (
            <button
              key={network.id}
              type="button"
              role="tab"
              aria-selected={network.id === networkId}
              className={network.id === networkId ? 'console-network active' : 'console-network'}
              style={{ '--network': network.color } as CSSProperties}
              onClick={() => update({ network: network.id, endpoint: null })}
              title={network.name}
            >
              <NetworkMark network={network} size={20} />
              <span>{network.name.split(' ')[0]}</span>
            </button>
          ))}
        </div>
        <label className="console-filter">
          <Icon name="search" size={15} />
          <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filtrar endpoints…" />
        </label>
        {!catalogs ? (
          <Loading rows={3} />
        ) : (
          <nav className="console-list" aria-label="Endpoints">
            {groups.map((group) => (
              <div key={group}>
                <p className="console-group">{group}</p>
                {visible
                  .filter((entry) => entry.endpoint.group === group)
                  .map((entry) => (
                    <button
                      key={entryId(entry)}
                      type="button"
                      className={selected && entryId(selected) === entryId(entry) ? 'console-item active' : 'console-item'}
                      onClick={() => update({ endpoint: entryId(entry) })}
                    >
                      <span className="method small">{entry.endpoint.method}</span>
                      <span className="console-item-text">
                        <code>{entry.endpoint.path}</code>
                        <small>{entry.endpoint.summary}</small>
                      </span>
                    </button>
                  ))}
              </div>
            ))}
            {!visible.length && <p className="hint">Ningún endpoint coincide.</p>}
          </nav>
        )}
      </aside>
      {selected ? <EndpointConsole key={entryId(selected)} entry={selected} /> : catalogs && <p className="empty">Elige un endpoint.</p>}
    </div>
  )
}
