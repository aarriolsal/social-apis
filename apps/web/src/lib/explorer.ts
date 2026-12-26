// The API explorer's pieces: an endpoint of a network, the path to try it with, and how to
// show what came back.
import type { ApiEndpoint } from '@social-apis/core'
import { t } from './i18n'

// An endpoint as the explorer lists it: its network and where that network's API is.
export type ExplorerEntry = { network: string; basePath: string; endpoint: ApiEndpoint }
export type Snippet = 'curl' | 'js' | 'python'

export const entryId = (entry: ExplorerEntry) => `${entry.network} ${entry.endpoint.method} ${entry.endpoint.path}`

export const buildPath = (entry: ExplorerEntry, values: Record<string, string>, raw: boolean) => {
  const path = entry.endpoint.path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(values[name] ?? ''))
  const query = new URLSearchParams()
  for (const param of entry.endpoint.params) {
    if (param.in === 'query' && values[param.name]) query.set(param.name, values[param.name])
  }
  if (raw) query.set('raw', '1')
  const search = query.toString()
  return `${entry.basePath}${path === '/' ? '' : path}${search ? `?${search}` : ''}`
}

export const examples = (endpoint: ApiEndpoint) => Object.fromEntries(endpoint.params.map((param) => [param.name, param.example]))

export const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export const snippet = (kind: Snippet, url: string) => {
  if (kind === 'curl') return `curl '${url}'`
  if (kind === 'js') return `const response = await fetch('${url}')\nconst data = await response.json()`
  return `import requests\n\ndata = requests.get('${url}').json()`
}

export const SNIPPETS: { id: Snippet; label: string }[] = [
  { id: 'curl', label: 'curl' },
  { id: 'js', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
]

export const STATUS_TEXT: Record<number, string> = {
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
