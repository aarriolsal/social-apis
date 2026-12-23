export const TELEGRAM_URL = 'https://t.me'
export const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
export const REQUEST_TIMEOUT_MS = 20_000
// Pages are kept this long: a channel's page is asked for by its card, its posts and «Para ti».
export const RESPONSE_TTL_MS = 2 * 60 * 1000
export const RESPONSE_CACHE_SIZE = 300

// A public @name: 4-32 letters, digits and underscores (5+ for new ones; some old ones are 4).
export const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{3,31}$/
export const POST_ID_PATTERN = /^\d{1,10}$/
