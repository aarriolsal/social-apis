// __NAME__: where its web is and how long requests wait and answers are kept.
export const BASE_URL = '__URL__'
export const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'
export const REQUEST_TIMEOUT_MS = 15_000
export const RESPONSE_TTL_MS = 60_000

// A @name it accepts.
export const USERNAME_PATTERN = /^[A-Za-z0-9_.]{1,40}$/
