import type { TextLinks } from '../../components/RichText'
import type { ApiState } from '../../lib/api'

export const NETWORK = 'tiktok'

// @mentions open the profile; #tags search TikTok.
export const TIKTOK_LINKS: TextLinks = {
  mention: (username) => `/tiktok/@${username}`,
  tag: (tag) => `/tiktok/search?q=${encodeURIComponent(`#${tag}`)}`,
}


// The error has its own message (AccountGate): an account is needed, or a captcha.
export const needsAccount = (state: ApiState<unknown>) =>
  state.status === 'error' && ['account_required', 'session_expired', 'captcha'].includes(state.error.code ?? '')

export const formatDuration = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
