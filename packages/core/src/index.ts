// Pieces shared by every network package. Keep it free of runtime dependencies:
// the web imports its types too.

// Description of a network's endpoints, served at GET /api/<network> for the
// web's API explorer.
export type ApiEndpointParam = {
  name: string
  in: 'path' | 'query'
  description: string
  example: string
}

export type ApiEndpoint = {
  method: 'GET'
  // Relative to `basePath`, with :params as in the Hono route.
  path: string
  group: string
  summary: string
  params: ApiEndpointParam[]
  // Whether ?raw=1 returns the untouched upstream response.
  raw: boolean
}

export type ApiCatalog = {
  network: string
  basePath: string
  endpoints: ApiEndpoint[]
}

// Meta's networks encode a post's numeric id as base64 (this alphabet) in its URL code.
const SHORTCODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export const shortcodeToId = (code: string): string | null => {
  let id = 0n
  for (const char of code) {
    const value = SHORTCODE_ALPHABET.indexOf(char)
    if (value < 0) return null
    id = id * 64n + BigInt(value)
  }
  return code ? id.toString() : null
}

export const idToShortcode = (id: string): string | null => {
  if (!/^\d+$/.test(id)) return null
  let value = BigInt(id)
  let code = ''
  do {
    code = SHORTCODE_ALPHABET[Number(value % 64n)] + code
    value /= 64n
  } while (value > 0n)
  return code
}

export * from './permissions'

// What a mapping needs and its fetch already checked is there: if it is not, an error that
// says which part of the network's answer was missing (rather than a crash further on).
export const required = <T>(value: T | null | undefined, what: string): T => {
  if (value == null) throw new Error(`Missing in the network's answer: ${what}`)
  return value
}

// Whether a value is one of a fixed list (a state, a kind, an action…): the check that lets it
// be used as that type, instead of asserting it.
export const isOneOf = <T extends string | number>(list: readonly T[], value: unknown): value is T => list.some((item) => item === value)

// The keys of an object written in the code, typed as its keys (Object.keys only says string).
export const keysOf = <O extends object>(object: O) => Object.keys(object).filter((key): key is Extract<keyof O, string> => key in object)

// Its entries, likewise: each key with the type of its own value.
export const entriesOf = <O extends object>(object: O) => keysOf(object).map((key) => [key, object[key]] as const)

// What a network answers, as the shape its types.ts describes. That shape is what the network
// sends today, not a promise kept: every map.ts reads each field as optional and checks what it
// uses. This is the one cast that stands for all of them (rawJson in core/server reads an answer
// with it), so no client or mapping writes its own.
export const rawData = <T>(data: unknown): T =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the reason is above: map.ts trusts nothing of it
  data as T
