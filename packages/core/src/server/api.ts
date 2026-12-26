// A network's API, declared once: each endpoint says its path, what it is, its parameters
// (validated here), how to load the network's data and how to map it. From that list
// `defineApi` builds both the Hono router and the catalog the web's API explorer reads
// (GET /api/<network>), so they can't drift apart.

import { isOneOf } from '../index'
import { Hono, type Context } from 'hono'
import type { ApiCatalog, ApiEndpoint } from '../index'
import { record, type ContentRecords } from './records'

// ---------------------------------------------------------------- parameters

type Parsed<T> = { value: T } | { error: string }

export type Param<T> = {
  in: 'path' | 'query'
  description: string
  example: string
  // The value from the URL (undefined when absent), checked and converted.
  parse: (raw: string | undefined) => Parsed<T>
}

type TextOptions = {
  // Only this shape (checked after trimming).
  pattern?: RegExp
  max?: number
}

const text = (raw: string | undefined, { pattern, max = 200 }: TextOptions, stripAt = false): Parsed<string> => {
  const trimmed = raw?.trim() ?? ''
  const value = stripAt ? trimmed.replace(/^@/, '') : trimmed
  if (!value) return { error: 'missing' }
  if (value.length > max) return { error: `at most ${max} characters` }
  if (pattern && !pattern.test(value)) return { error: 'not valid' }
  return { value }
}

export const param = {
  // A part of the path (/users/:username). A leading @ is removed.
  path: (description: string, example: string, options: TextOptions = {}): Param<string> => ({
    in: 'path',
    description,
    example,
    parse: (raw) => text(raw, options, true),
  }),
  // ?name=text, required.
  query: (description: string, example: string, options: TextOptions = {}): Param<string> => ({
    in: 'query',
    description,
    example,
    parse: (raw) => text(raw, options),
  }),
  // ?name=text, or null when absent.
  optional: (description: string, example: string, options: TextOptions = {}): Param<string | null> => ({
    in: 'query',
    description,
    example,
    parse: (raw) => (raw?.trim() ? text(raw, options) : { value: null }),
  }),
  // ?name= one of `values`, `fallback` when absent.
  oneOf: <const V extends string>(values: readonly V[], fallback: V, description: string): Param<V> => ({
    in: 'query',
    description: `${description} (${values.join(', ')}; por defecto ${fallback})`,
    example: fallback,
    parse: (raw) => {
      const value = raw?.trim() || fallback
      return isOneOf(values, value) ? { value } : { error: `use ${values.join(', ')}` }
    },
  }),
  // ?name= a whole number between min and max, `fallback` when absent.
  int: (min: number, max: number, fallback: number, description: string): Param<number> => ({
    in: 'query',
    description: `${description} (${min}-${max}; por defecto ${fallback})`,
    example: String(fallback),
    parse: (raw) => {
      const value = Number(raw?.trim() || fallback)
      return Number.isInteger(value) && value >= min && value <= max ? { value } : { error: `use a whole number from ${min} to ${max}` }
    },
  }),
}

type Params = Record<string, Param<unknown>>
type Values<P extends Params> = { [K in keyof P]: P[K] extends Param<infer T> ? T : never }

// ---------------------------------------------------------------- endpoints

type Base<P extends Params> = {
  // Relative to /api/<network>, with :params as in Hono.
  path: string
  // Section of the explorer it is listed under, and what it gives (in Spanish).
  group: string
  summary: string
  params?: P
  // A check across parameters; returns the error message, or null when fine.
  check?: (values: Values<P>) => string | null
}

// Loads the network's data and maps it. ?raw=1 returns the data as loaded (or `raw(data)`).
type Loaded<P extends Params, D, M = unknown> = Base<P> & {
  // The network's data, or null when it doesn't exist (404 with `notFound`).
  load: (values: Values<P>) => Promise<D | null>
  // The API's shape; null also means 404. Without it the data is already the answer, and
  // the endpoint has no ?raw=1.
  map?: (data: D, values: Values<P>) => M
  raw?: (data: D) => unknown
  notFound?: string
  // The profiles and posts in the mapped answer, to keep them (see ./records). Runs after
  // answering; not for ?raw=1.
  store?: (answer: NonNullable<M>, values: Values<P>) => ContentRecords
}

// Answers by itself (e.g. streams a file). No ?raw=1.
type Handled<P extends Params> = Base<P> & {
  handle: (values: Values<P>, context: Context) => Response | Promise<Response>
}

export type Endpoint = Loaded<Params, unknown> | Handled<Params>

// Declares one endpoint, with its parameters' types checked against `load`, `map`…
export function endpoint<P extends Params, D, M = unknown>(definition: Loaded<P, D, M>): Endpoint
export function endpoint<P extends Params>(definition: Handled<P>): Endpoint
export function endpoint(definition: Endpoint): Endpoint {
  return definition
}

// A JSON answer (Hono's own helper wants statically known bodies).
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=UTF-8' } })

const wantsRaw = (context: Context) => ['1', 'true'].includes(context.req.query('raw') ?? '')

const describe = (definition: Endpoint): ApiEndpoint => ({
  method: 'GET',
  path: definition.path,
  group: definition.group,
  summary: definition.summary,
  params: Object.entries(definition.params ?? {}).map(([name, item]) => ({
    name,
    in: item.in,
    description: item.description,
    example: item.example,
  })),
  raw: 'load' in definition && Boolean(definition.map),
})

// The path's :params must be exactly the declared path parameters (checked at startup).
const checkPathParams = (network: string, definition: Endpoint) => {
  const inPath = [...definition.path.matchAll(/:(\w+)/g)].map((match) => match[1]).sort()
  const declared = Object.entries(definition.params ?? {})
    .filter(([, item]) => item.in === 'path')
    .map(([name]) => name)
    .sort()
  if (inPath.join() !== declared.join())
    throw new Error(`${network} ${definition.path}: path params ${inPath.join(', ')} but declared ${declared.join(', ')}`)
}

// How to bring a followed item up to date in the background (packages/db jobs): the paths
// of this API to ask, relative to /api/<id>. What they return is kept like any answer.
export type Refresh = {
  // By kind of item (profile, tag, place, community…): the paths for its key.
  [kind: string]: (key: string) => string[]
}

// Going back in a list, for an index (e.g. a Telegram channel's older posts): the path of
// the page before `cursor` and where the next one starts in its answer.
export type Backfill = { path: (key: string, cursor: number | null) => string; next: (answer: unknown) => number | null; pages: number }

// The path of this API that reads one kept post (from its id and link), to check it still
// exists: 404 when the network says it doesn't. Null when it can't be read alone.
export type PostPath = (post: { id: string; url: string | null }) => string | null

// Something that can be collected on a schedule besides followed items (a country's trends,
// a search…): what to ask for and how to name it. Only what reads without an account's
// browser, so nothing runs unattended in it.
export type CollectParam = {
  name: string
  label: string
  // A choice among these; without them, free text.
  options?: { value: string; label: string }[]
  default?: string
  placeholder?: string
}

export type Collector = {
  // trend: what's popular; search: a query. A network's `search` collector (one param, q) is
  // what the collection page's topics use: the same query in every network that has one.
  group: 'trend' | 'search'
  label: string
  // Only with the network's account connected (without one, its runs fail).
  account?: boolean
  params: CollectParam[]
  // The paths of this API to ask, relative to /api/<id>, for the chosen values.
  paths: (values: Record<string, string>) => string[]
  // A short name for it, e.g. «España · hoy».
  title: (values: Record<string, string>) => string
}

// An index the network can grow on its own (Telegram: public channels): items read regularly,
// with their history (`backfill`), that enter only if they pass `accept` and that bring in the
// ones their posts mention or link to. Its items are profiles at /<id>/@<key> in the web.
export type Index = {
  // Kind of item (a key of `refresh`).
  kind: string
  // For the collection page: its title, what an item is called (one, many), what is typed to
  // add one and what its size counts.
  title: string
  item: readonly [string, string]
  placeholder: string
  sizeLabel: string
  // A valid key, as a regular expression that JavaScript and PostgreSQL read alike.
  key: string
  // A typed name or link → its key, or null.
  parse: (input: string) => string | null
  // Whether a found item enters, from the answer of its first refresh path: null reason if so.
  accept: (card: unknown, minSize: number) => { size: number | null; reason: string | null }
  // Links in its posts that name another one: their domains, and a regular expression (both
  // languages) whose first group is the key.
  links: { domains: string[]; pattern: string }
}

export type NetworkApi = {
  // Its id: mounted under /api/<id>.
  id: string
  routes: Hono
  catalog: ApiCatalog
  refresh: Refresh
  backfill: Record<string, Backfill>
  collect: Record<string, Collector>
  postPath?: PostPath
  index?: Index
  // Its own service's port on this computer (scripts/services.ts; PORT changes it).
  port: number
  // Where its photos and videos are (and their subdomains): what /api/download may fetch.
  mediaHosts: string[]
}

// The router and catalog of a network's endpoints. GET / of the router is the catalog.
// The values of a route's :params, as Hono gives them (its types don't know a path built at run time).
const isPathValues = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' && value !== null && Object.values(value).every((item) => typeof item === 'string')

// The endpoint's parameters, parsed and checked, or the answer that refuses them.
const readValues = (definition: Endpoint, context: Context): Record<string, unknown> | Response => {
  const params: unknown = context.req.param()
  const pathValues: Record<string, string | undefined> = isPathValues(params) ? params : {}
  const values: Record<string, unknown> = {}
  for (const [name, item] of Object.entries(definition.params ?? {})) {
    const parsed = item.parse(item.in === 'path' ? pathValues[name] : context.req.query(name))
    if ('error' in parsed) {
      // A path that can't name anything (an impossible id) is «not found»; a bad option, a 400.
      if (item.in === 'path') return json({ error: ('notFound' in definition && definition.notFound) || 'Not found' }, 404)
      return json({ error: `Invalid ${name}: ${parsed.error}` }, 400)
    }
    values[name] = parsed.value
  }
  const problem = definition.check?.(values)
  return problem ? json({ error: problem }, 400) : values
}

// What a loaded endpoint answers: the raw data with ?raw=1, else mapped (and kept, with `store`).
const answerLoaded = async (definition: Loaded<Params, unknown>, values: Record<string, unknown>, context: Context) => {
  const notFound = { error: definition.notFound ?? 'Not found' }
  const data = await definition.load(values)
  if (data == null) return json(notFound, 404)
  if (definition.map && wantsRaw(context)) return json(definition.raw ? definition.raw(data) : data)
  const answer = definition.map ? definition.map(data, values) : data
  if (answer == null) return json(notFound, 404)
  const store = definition.store
  if (store) record(() => store(answer, values))
  return json(answer)
}

export const defineApi = ({
  id,
  endpoints,
  refresh = {},
  backfill = {},
  collect = {},
  postPath,
  index,
  port,
  mediaHosts = [],
}: {
  id: string
  endpoints: Endpoint[]
  refresh?: Refresh
  backfill?: Record<string, Backfill>
  collect?: Record<string, Collector>
  postPath?: PostPath
  index?: Index
  port: number
  mediaHosts?: string[]
}): NetworkApi => {
  const catalog: ApiCatalog = { network: id, basePath: `/api/${id}`, endpoints: [] }
  const routes = new Hono()
  routes.get('/', (context) => context.json(catalog))

  for (const definition of endpoints) {
    checkPathParams(id, definition)
    catalog.endpoints.push(describe(definition))

    routes.get(definition.path, async (context) => {
      const read = readValues(definition, context)
      if (read instanceof Response) return read
      if ('handle' in definition) return definition.handle(read, context)
      return answerLoaded(definition, read, context)
    })
  }
  return { id, routes, catalog, refresh, backfill, collect, postPath, index, port, mediaHosts }
}
