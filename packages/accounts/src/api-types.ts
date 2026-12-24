// Shapes of the /api/accounts JSON. Standalone (no server code), so the web can import it.

export type AccountNetworkId = 'x' | 'instagram' | 'threads' | 'tiktok'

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
