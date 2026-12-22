export const THREADS_APP_ID = '238260118697367'
export const THREADS_BASE_URL = 'https://www.threads.com'
export const GRAPHQL_ENDPOINT = `${THREADS_BASE_URL}/api/graphql`
export const TAG_PAGE_URL = `${THREADS_BASE_URL}/tag`
// Public page used to obtain a fresh LSD token.
export const SESSION_BOOTSTRAP_URL = `${THREADS_BASE_URL}/@threads`
export const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
// Threads issues logged-out LSD tokens that live for a while; refresh well before that.
export const SESSION_TTL_MS = 30 * 60 * 1000

export { QUERIES } from './queries'
export const REQUEST_TIMEOUT_MS = 20_000
// Answers are kept this long: a page asks the same thing several times.
export const RESPONSE_TTL_MS = 2 * 60 * 1000
export const RESPONSE_CACHE_SIZE = 300
