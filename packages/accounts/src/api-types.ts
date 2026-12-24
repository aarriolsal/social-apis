// Shapes of the /api/accounts JSON. Standalone (no server code), so the web can import it.

// The networks with an account: the keys of ACCOUNT_NETWORKS (a type only: no server code here).
import type { AccountNetwork } from './networks'

export type AccountNetworkId = AccountNetwork

export type AccountStatus = {
  network: AccountNetworkId
  name: string
  session_cookies: string[]
  domain: string
  connected: boolean
  status: 'ok' | 'expired' | null
  user_id: string | null
  username: string | null
  connected_at: string | null
  checked_at: string | null
}
