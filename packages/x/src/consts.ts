export const X_BASE_URL = 'https://x.com'
export const X_API_URL = 'https://api.x.com'

// The public token of X's own web client (in its JS bundles). With a guest token
// (see ./client) it reads public profiles, posts and communities without logging in.
export const WEB_BEARER = 'AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs=1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA'

export const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const REQUEST_TIMEOUT_MS = 20_000
// Guest tokens last a few hours; renewed sooner when X rejects or limits one.
export const GUEST_TOKEN_TTL_MS = 2 * 60 * 60 * 1000
// Responses are kept briefly: a page asks the same thing several times (profile, posts).
export const RESPONSE_TTL_MS = 2 * 60 * 1000
export const RESPONSE_CACHE_SIZE = 300
