export const INSTAGRAM_BASE_URL = 'https://www.instagram.com'

export const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

// Pages are cached this long: Instagram limits logged-out visitors per IP, and
// profiles or posts do not change that fast.
export const PAGE_TTL_MS = 5 * 60 * 1000
export const PAGE_CACHE_SIZE = 200
export const REQUEST_TIMEOUT_MS = 20_000

// Relay queries each public page resolves on the server and embeds in its HTML.
export const QUERIES = {
  PROFILE: 'PolarisLoggedOutDesktopWWWProfileRootContentQuery',
  PROFILE_POSTS: 'PolarisLoggedOutDesktopWWWProfilePostsTabContentQuery',
  PROFILE_REELS: 'PolarisLoggedOutDesktopWWWProfileReelsTabContentQuery',
  POST: 'PolarisLoggedOutDesktopWWWPostRootContentQuery',
  POPULAR: 'PolarisLoggedOutPopularSearchPageQuery',
  LOCATION: 'PolarisExploreLocationsContainerQuery',
  LOCATION_POSTS: 'PolarisLocationPageTabContentQuery',
} as const
