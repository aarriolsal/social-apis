// Shapes of the /api/accounts JSON. Standalone (no server code), so the web can import it.

export type AccountNetworkId = 'x' | 'instagram' | 'threads' | 'tiktok'

export type ConnectState = {
  status: 'waiting' | 'connected' | 'cancelled' | 'timeout' | 'error'
  // window: a Chrome window on the server's screen; remote: the page shown in the web.
  view?: 'window' | 'remote'
  message?: string
  started_at: string
}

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
  connect: ConnectState | null
}
