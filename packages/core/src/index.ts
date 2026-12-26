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
