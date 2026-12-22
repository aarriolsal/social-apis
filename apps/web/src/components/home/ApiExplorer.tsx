import { useState, type FormEvent } from 'react'
import type { ApiCatalog, ApiEndpoint } from '@social-apis/core'
import { useApi } from '../../lib/api'
import { Icon } from '../Icons'
import { JsonView } from '../JsonView'
import { Async } from '../States'

type Result = {
  url: string
  status: number
  ms: number
  bytes: number
  text: string
}

const buildUrl = (basePath: string, endpoint: ApiEndpoint, values: Record<string, string>, raw: boolean) => {
  const path = endpoint.path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(values[name] ?? ''))
  const query = new URLSearchParams()
  for (const param of endpoint.params) {
    if (param.in === 'query' && values[param.name]) query.set(param.name, values[param.name])
  }
  if (raw) query.set('raw', '1')
  const search = query.toString()
  return `${basePath}${path === '/' ? '' : path}${search ? `?${search}` : ''}`
}

const examples = (endpoint: ApiEndpoint) => Object.fromEntries(endpoint.params.map((param) => [param.name, param.example]))

const formatBytes = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`)

const CopyButton = ({ text, label }: { text: string; label: string }) => {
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

const EndpointForm = ({ basePath, endpoint }: { basePath: string; endpoint: ApiEndpoint }) => {
  const [values, setValues] = useState(() => examples(endpoint))
  const [raw, setRaw] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [pending, setPending] = useState(false)
  const url = buildUrl(basePath, endpoint, values, raw)

  const send = async (event: FormEvent) => {
    event.preventDefault()
    setPending(true)
    const started = performance.now()
    try {
      const response = await fetch(url)
      const body = await response.text()
      let text = body
      try {
        text = JSON.stringify(JSON.parse(body), null, 2)
      } catch {
        // Not JSON: show it as it came.
      }
      setResult({ url, status: response.status, ms: Math.round(performance.now() - started), bytes: body.length, text })
    } catch (error) {
      setResult({ url, status: 0, ms: Math.round(performance.now() - started), bytes: 0, text: String(error) })
    } finally {
      setPending(false)
    }
  }

  const absoluteUrl = `${window.location.origin}${url}`

  return (
    <div className="explorer-detail">
      <p className="explorer-title">
        <span className="method">{endpoint.method}</span>
        <code>
          {basePath}
          {endpoint.path}
        </code>
      </p>
      <p className="muted">{endpoint.summary}</p>

      <form className="explorer-form" onSubmit={send}>
        {endpoint.params.map((param) => (
          <label key={param.name}>
            <span>
              <code>{param.name}</code> <small className="muted">{param.in === 'path' ? 'ruta' : 'query'}</small>
            </span>
            <input
              value={values[param.name] ?? ''}
              onChange={(event) => setValues((current) => ({ ...current, [param.name]: event.target.value }))}
              placeholder={param.example || 'opcional'}
              required={param.in === 'path'}
            />
            <small className="muted">{param.description}</small>
          </label>
        ))}
        {endpoint.raw && (
          <label className="checkbox">
            <input type="checkbox" checked={raw} onChange={(event) => setRaw(event.target.checked)} />
            Respuesta original de la red (<code>raw=1</code>)
          </label>
        )}
        <div className="explorer-actions">
          <button type="submit" className="primary-button" disabled={pending}>
            {pending ? 'Enviando…' : 'Enviar'}
          </button>
          <CopyButton text={absoluteUrl} label="Copiar URL" />
          <CopyButton text={`curl '${absoluteUrl}'`} label="Copiar curl" />
        </div>
      </form>

      {result && (
        <div className="explorer-result">
          <p className="explorer-meta">
            <span className={result.status >= 200 && result.status < 300 ? 'status ok' : 'status error'}>
              {result.status || 'Error'}
            </span>
            <span className="muted">
              {result.ms} ms · {formatBytes(result.bytes)}
            </span>
            <a href={result.url} target="_blank" rel="noreferrer" className="text-button">
              <Icon name="external" size={14} /> Abrir
            </a>
          </p>
          <JsonView text={result.text} />
        </div>
      )}
    </div>
  )
}

// Lists the endpoints a network publishes at `apiBase` and lets you try them.
export const ApiExplorer = ({ apiBase }: { apiBase: string }) => {
  const catalog = useApi<ApiCatalog>(apiBase)
  const [selected, setSelected] = useState(0)

  return (
    <section className="home-section" id="api">
      <div className="section-head">
        <h2>Explorador de la API</h2>
      </div>
      <Async state={catalog} rows={2}>
        {(data) => {
          const groups = [...new Set(data.endpoints.map((endpoint) => endpoint.group))]
          const endpoint = data.endpoints[selected] ?? data.endpoints[0]

          return (
            <div className="explorer">
              <nav className="explorer-list" aria-label="Endpoints">
                {groups.map((group) => (
                  <div key={group}>
                    <p className="explorer-group">{group}</p>
                    {data.endpoints.map((item, index) =>
                      item.group === group ? (
                        <button
                          key={item.path}
                          type="button"
                          className={index === selected ? 'explorer-item active' : 'explorer-item'}
                          onClick={() => setSelected(index)}
                        >
                          <span>{item.summary}</span>
                          <code>{item.path}</code>
                        </button>
                      ) : null,
                    )}
                  </div>
                ))}
              </nav>
              {/* key: reset the form when switching endpoints. */}
              <EndpointForm key={endpoint.path} basePath={data.basePath} endpoint={endpoint} />
            </div>
          )
        }}
      </Async>
    </section>
  )
}
