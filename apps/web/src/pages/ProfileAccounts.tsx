import { useCallback, useEffect, useState } from 'react'
import type { AccountStatus } from '@social-apis/accounts/api-types'
import { ConfirmDialog } from '../components/Dialog'
import { PasteSession } from './PasteSession'
import { BrowserExtension } from './BrowserExtension'
import { ACCOUNTS_PATH, apiSend, invalidate } from '../lib/api'
import { formatRelative } from '../lib/format'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS } from '../networks'

// Each network's account (its definition's `account`: what it adds, its login page). Networks
// without it use none: their card only shows up if one was connected before, to disconnect it.
const ACCOUNTS = Object.fromEntries(NETWORKS.flatMap((network) => (network.account ? [[network.id, network.account]] : [])))

type AccountsList = { accounts: AccountStatus[] }

const ORDER = NETWORKS.map((network) => network.id)

const fetchAccounts = async (): Promise<AccountsList> => {
  const response = await fetch(ACCOUNTS_PATH)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

const AccountRow = ({ account, onChange }: { account: AccountStatus; onChange: () => void }) => {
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
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(null)
      onChange()
    }
  }

  const base = `${ACCOUNTS_PATH}/${account.network}`

  const status = account.status === 'ok' ? 'Conectada' : account.status === 'expired' ? 'Sesión caducada' : 'Sin conectar'

  const about = ACCOUNTS[account.network]
  const badge = account.status === 'ok' ? 'ok' : account.connected ? 'warn' : ''

  return (
    <li className="net-account">
      <div className="net-account-head">
        <NetworkMark network={{ id: account.network, name: account.name }} size={36} />
        <div className="net-account-title">
          {about ? (
            <a
              href={about.login}
              target="_blank"
              rel="noopener noreferrer"
              className="net-account-name"
              title={`Iniciar sesión en ${account.name} (en otra pestaña)`}
            >
              {account.name}
            </a>
          ) : (
            <strong className="net-account-name">{account.name}</strong>
          )}
          {account.connected && (
            <small className="muted">
              {account.username && `@${account.username} · `}
              {account.connected_at ? `conectada ${formatRelative(account.connected_at)}` : 'conectada'}
              {account.checked_at && ` · comprobada ${formatRelative(account.checked_at)}`}
            </small>
          )}
        </div>
        <span className={`account-badge ${badge}`}>{status}</span>
      </div>
      <p className="net-account-unlocks">{about?.unlocks ?? 'De momento no se usa: todo lo de esta red funciona sin sesión.'}</p>
      {error && <p className="error-text">{error}</p>}
      <div className="net-account-actions">
        {account.connected && (
          <button type="button" className="text-button danger" disabled={Boolean(busy)} onClick={() => setConfirming(true)}>
            Desconectar
          </button>
        )}
        {account.connected && (
          <button
            type="button"
            className="secondary-button small"
            disabled={Boolean(busy)}
            onClick={() => act('check', 'POST', `${base}/check`)}
          >
            {busy === 'check' ? 'Comprobando…' : 'Comprobar'}
          </button>
        )}
        {account.status !== 'ok' && (
          <button type="button" className="primary-button small" disabled={Boolean(busy)} onClick={() => setPasting(true)}>
            Pegar sesión
          </button>
        )}
      </div>
      <ConfirmDialog
        open={confirming}
        title={`¿Desconectar ${account.name}?`}
        confirmLabel="Desconectar"
        danger
        onConfirm={() => void act('disconnect', 'DELETE', base)}
        onCancel={() => setConfirming(false)}
      >
        <p>Se borrará la sesión guardada.</p>
      </ConfirmDialog>
      <PasteSession account={account} open={pasting} onClose={() => setPasting(false)} onDone={onChange} />
    </li>
  )
}

// The networks' accounts, for what needs a session there (searching X, TikTok's videos…):
// connect, check or disconnect each one, and how it works, folded.
export const NetworkAccounts = () => {
  const [list, setList] = useState<AccountsList | null>(null)
  const accounts = list?.accounts
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    fetchAccounts()
      .then((loaded) => {
        setList(loaded)
        setError(null)
      })
      .catch((caught: Error) => setError(caught.message))
  }, [])

  useEffect(load, [load])

  return (
    <>
      <BrowserExtension />
      {error && <p className="error-text">No se pudieron cargar las cuentas: {error}</p>}
      <ul className="account-list">
        {accounts
          ?.filter((account) => ACCOUNTS[account.network] || account.connected)
          .sort((a, b) => ORDER.indexOf(a.network) - ORDER.indexOf(b.network))
          .map((account) => (
            <AccountRow key={account.network} account={account} onChange={load} />
          ))}
      </ul>
      <details className="accounts-help">
        <summary>Cómo funciona y qué se guarda</summary>
        <p>
          Inicias sesión tú en la web oficial de la red, en tu navegador, y la extensión (o «Pegar sesión») envía aquí sus cookies: la
          contraseña nunca pasa por esta aplicación. La sesión se guarda en un archivo del servidor que solo lee el servicio de esa red, y
          con ella la aplicación hace las mismas peticiones que la web de la red, sin abrir ningún navegador. No sale por la API ni va a la
          base de datos; «Desconectar» la borra.
        </p>
        <p>Si cierras sesión en tu navegador, la red puede invalidarla también aquí: vuelve a enviarla con la extensión.</p>
        <p>Usa cuentas secundarias: el uso automatizado va contra las normas de estas redes y pueden bloquear la cuenta.</p>
      </details>
    </>
  )
}
