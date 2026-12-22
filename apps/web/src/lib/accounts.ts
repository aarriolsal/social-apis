import type { AccountStatus } from '@social-apis/browser/api-types'
import { ACCOUNTS_PATH, useApi } from './api'

// The accounts connected in «Cuentas» (one per network at most).
export const useAccounts = () => {
  const accounts = useApi<{ accounts: AccountStatus[] }>(ACCOUNTS_PATH)
  return accounts.status === 'success' ? accounts.data.accounts : null
}

// Whether `network` has an account connected and still logged in; null while loading.
export const useConnected = (network: string) => {
  const accounts = useAccounts()
  return accounts && accounts.some((account) => account.network === network && account.status === 'ok')
}
