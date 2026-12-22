import type { AccountStatus } from '@social-apis/browser/api-types'
import { ACCOUNTS_PATH, useApi } from '../../lib/api'
import { resolveXLink } from '../../lib/format'
import type { TextLinks } from '../../components/RichText'

export const NETWORK = 'x'

// @mentions open the profile; #tags, which X only shows logged in, search every network.
export const X_LINKS: TextLinks = {
  mention: (username) => `/x/@${username}`,
  tag: (tag) => `/search?q=${encodeURIComponent(`#${tag}`)}`,
  // Posts, lives, Spaces and profiles of x.com open here.
  url: resolveXLink,
}

const monthYear = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' })
export const formatJoined = (iso: string) => monthYear.format(new Date(iso))

// Whether an X account is connected (then X can be searched); null while loading.
export const useXAccount = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  if (accounts.status !== 'success') return null
  return accounts.data.accounts.some((account) => account.network === 'x' && account.status === 'ok')
}
