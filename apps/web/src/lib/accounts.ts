import type { AccountStatus } from '@social-apis/accounts/api-types'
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

// The @name of `network`'s connected account: '' when connected but its name isn't known
// yet, null when none is logged in, undefined while loading.
export const useAccountName = (network: string): string | null | undefined => {
  const accounts = useAccounts()
  if (!accounts) return undefined
  const account = accounts.find((item) => item.network === network && item.status === 'ok')
  return account ? (account.username ?? '') : null
}

// The @names of the connected accounts of `networks` («@a · @b»), or null.
export const useAccountNames = (networks: string[]) => {
  const accounts = useAccounts()
  const names = (accounts ?? [])
    .filter((account) => networks.includes(account.network) && account.status === 'ok' && account.username)
    .map((account) => `@${account.username}`)
  return accounts ? names.join(' · ') || null : undefined
}
