import type { AccountStatus } from '@social-apis/browser/api-types'
import type { TextLinks } from '../../components/RichText'
import { ACCOUNTS_PATH, useApi, type ApiState } from '../../lib/api'

export const NETWORK = 'tiktok'

// @mentions open the profile; #tags search TikTok.
export const TIKTOK_LINKS: TextLinks = {
  mention: (username) => `/tiktok/@${username}`,
  tag: (tag) => `/tiktok/search?q=${encodeURIComponent(`#${tag}`)}`,
}

// Whether a TikTok account is connected (and still logged in) in Accounts.
export const useTikTokAccount = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  if (accounts.status !== 'success') return null
  return accounts.data.accounts.some((account) => account.network === 'tiktok' && account.status === 'ok')
}

// The error has its own message (AccountGate): an account is needed, or a captcha.
export const needsAccount = (state: ApiState<unknown>) =>
  state.status === 'error' && ['account_required', 'session_expired', 'captcha'].includes(state.error.code ?? '')

export const formatDuration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
