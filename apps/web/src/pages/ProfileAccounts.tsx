import { useCallback, useEffect, useState } from 'react'
import type { AccountStatus } from '@social-apis/accounts/apiTypes'
import { ConfirmDialog } from '../components/Dialog'
import { PasteSession } from './PasteSession'
import { BrowserExtension } from './BrowserExtension'
import { ACCOUNTS_PATH, apiGetFresh, apiSend, invalidate } from '../lib/api'
import { formatRelative } from '../lib/format'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS } from '../networks'
import { t } from '../lib/i18n'
import { may } from '../lib/access'
import { errorMessage } from '../lib/errors'

// Each network's account (its definition's `account`: what it adds, its login page). Networks
// without it use none: their card only shows up if one was connected before, to disconnect it.
const ACCOUNTS = Object.fromEntries(NETWORKS.flatMap((network) => (network.account ? [[network.id, network.account]] : [])))

type AccountsList = { accounts: AccountStatus[] }

const ORDER = NETWORKS.map((network) => network.id)

const fetchAccounts = (base: string) => apiGetFresh<AccountsList>(base)

const statusText = (account: AccountStatus) => {
  if (account.status === 'ok') return t('profile.connected')
  return account.status === 'expired' ? t('accounts.sessionExpired') : t('profile.notConnected')
}

// The network, the account connected (and since when) and how it is.
const AccountHead = ({ account }: { account: AccountStatus }) => {
  const about = ACCOUNTS[account.network]
  const badge = account.status === 'ok' ? 'ok' : account.connected ? 'warn' : ''
  return (
    <div className="net-account-head">
      <NetworkMark network={{ id: account.network, name: account.name }} size={36} />
      <div className="net-account-title">
        {about ? (
          <a
            href={about.login}
            target="_blank"
            rel="noopener noreferrer"
            className="net-account-name"
            title={t('accounts.login', { network: account.name })}
          >
            {account.name}
          </a>
        ) : (
          <strong className="net-account-name">{account.name}</strong>
        )}
        {account.connected && (
          <small className="muted">
            {account.username && `@${account.username} · `}
            {account.connected_at ? t('accounts.connectedAt', { when: formatRelative(account.connected_at) }) : t('accounts.connected')}
            {account.checked_at && t('accounts.checkedAt', { when: formatRelative(account.checked_at) })}
          </small>
        )}
      </div>
      <span className={`account-badge ${badge}`}>{statusText(account)}</span>
    </div>
  )
}

// Disconnect or check a connected one; paste a session when it has none that works.
const AccountActions = ({
  account,
  busy,
  onDisconnect,
  onCheck,
  onPaste,
}: {
  account: AccountStatus
  busy: string | null
  onDisconnect: () => void
  onCheck: () => void
  onPaste: () => void
}) => (
  <div className="net-account-actions">
    {account.connected && (
      <button type="button" className="text-button danger" disabled={Boolean(busy)} onClick={onDisconnect}>
        {t('accounts.disconnect')}
      </button>
    )}
    {account.connected && (
      <button type="button" className="secondary-button small" disabled={Boolean(busy)} onClick={onCheck}>
        {busy === 'check' ? t('paste.checking') : t('accounts.check')}
      </button>
    )}
    {account.status !== 'ok' && (
      <button type="button" className="primary-button small" disabled={Boolean(busy)} onClick={onPaste}>
        {t('accounts.paste')}
      </button>
    )}
  </div>
)

const AccountRow = ({
  account,
  base: accountsBase,
  manage,
  onChange,
}: {
  account: AccountStatus
  base: string
  manage: boolean
  onChange: () => void
}) => {
  const [confirming, setConfirming] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const act = async (label: string, method: 'POST' | 'DELETE', path: string) => {
    setBusy(label)
    setError(null)
    try {
      await apiSend(method, path)
      // Answers that depended on the account (e.g. X search) may change.
      invalidate('/api/')
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(null)
      onChange()
    }
  }

  const base = `${accountsBase}/${account.network}`

  const about = ACCOUNTS[account.network]

  return (
    <li className="net-account">
      <AccountHead account={account} />
      <p className="net-account-unlocks">{about?.unlocks ?? t('accounts.unused')}</p>
      {error && <p className="error-text">{error}</p>}
      {manage && (
        <AccountActions
          account={account}
          busy={busy}
          onDisconnect={() => setConfirming(true)}
          onCheck={() => void act('check', 'POST', `${base}/check`)}
          onPaste={() => setPasting(true)}
        />
      )}
      <ConfirmDialog
        open={confirming}
        title={t('accounts.disconnectConfirm', { network: account.name })}
        confirmLabel={t('accounts.disconnect')}
        danger
        onConfirm={() => void act('disconnect', 'DELETE', base)}
        onCancel={() => setConfirming(false)}
      >
        <p>{t('accounts.willDelete')}</p>
      </ConfirmDialog>
      <PasteSession account={account} base={accountsBase} open={pasting} onClose={() => setPasting(false)} onDone={onChange} />
    </li>
  )
}

// The networks' accounts, for what needs a session there (searching X, TikTok's videos…):
// connect, check or disconnect each one, and how it works, folded. `base`: whose (the
// administration manages another user's at /api/admin/users/<id>/accounts).
export const NetworkAccounts = ({ base = ACCOUNTS_PATH, own = true }: { base?: string; own?: boolean }) => {
  // Their own, if their role allows connecting them; another user's, from the administration.
  const manage = !own || may('accounts.connect')
  const [list, setList] = useState<AccountsList | null>(null)
  const accounts = list?.accounts
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    fetchAccounts(base)
      .then((loaded) => {
        setList(loaded)
        setError(null)
      })
      .catch((caught: Error) => setError(caught.message))
  }, [base])

  useEffect(load, [load])

  return (
    <>
      {own && manage && <BrowserExtension />}
      {!manage && <p className="hint">{t('accounts.notAllowed')}</p>}
      {error && <p className="error-text">{t('accounts.loadFailed', { error })}</p>}
      <ul className="account-list">
        {accounts
          ?.filter((account) => ACCOUNTS[account.network] || account.connected)
          .sort((a, b) => ORDER.indexOf(a.network) - ORDER.indexOf(b.network))
          .map((account) => (
            <AccountRow key={account.network} account={account} base={base} manage={manage} onChange={load} />
          ))}
      </ul>
      {own && manage && (
        <details className="accounts-help">
          <summary>{t('accounts.howTitle')}</summary>
          <p>{t('accounts.how1')}</p>
          <p>{t('accounts.how2')}</p>
          <p>{t('accounts.how3')}</p>
        </details>
      )}
    </>
  )
}
