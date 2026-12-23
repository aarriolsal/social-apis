import { useCallback, useEffect, useState } from 'react'
import type { AccountStatus } from '@social-apis/browser/api-types'
import { ConfirmDialog } from '../components/Dialog'
import { RemoteLogin } from '../components/RemoteLogin'
import { PasteSession } from './PasteSession'
import { BrowserExtension } from './BrowserExtension'
import { ACCOUNTS_PATH, apiSend, invalidate } from '../lib/api'
import { formatRelative } from '../lib/format'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS } from '../networks'

// What an account adds in each network (its definition's `account`). Networks without
// it use none: their card only shows up if one was connected before, to disconnect it.
const UNLOCKS: Record<string, string> = Object.fromEntries(
  NETWORKS.flatMap((network) => (network.account ? [[network.id, network.account.unlocks]] : [])),
)

type AccountsList = { accounts: AccountStatus[]; login: 'window' | 'remote'; elsewhere?: string[] }

const ORDER = NETWORKS.map((network) => network.id)

const fetchAccounts = async (): Promise<AccountsList> => {
  const response = await fetch(ACCOUNTS_PATH)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

// A network whose account lives in another instance: nothing to connect here.
const ElsewhereRow = ({ account }: { account: AccountStatus }) => (
  <li className="net-account">
    <div className="net-account-main">
      <NetworkMark network={{ id: account.network, name: account.name }} size={28} />
      <span className="net-account-text">
        <strong>{account.name}</strong>
        <small className="muted">
          Se conecta en la instancia del ordenador (la que corre fuera de Docker), en su página «Perfil»: esta le pide allí lo que necesita
          navegador.
        </small>
      </span>
      <span className="account-badge">En el ordenador</span>
    </div>
  </li>
)

const AccountRow = ({ account, onChange }: { account: AccountStatus; onChange: () => void }) => {
  const [confirming, setConfirming] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const waiting = account.connect?.status === 'waiting'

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
  const finished = account.connect && account.connect.status !== 'waiting' && account.connect.status !== 'connected'

  const status = waiting
    ? 'Esperando login…'
    : account.status === 'ok'
      ? 'Conectada'
      : account.status === 'expired'
        ? 'Sesión caducada'
        : 'Sin conectar'

  return (
    <li className={`net-account${waiting ? ' open' : ''}`}>
      <div className="net-account-main">
        <NetworkMark network={{ id: account.network, name: account.name }} size={28} />
        <span className="net-account-text">
          <strong>
            {account.name}
            {account.connected && (account.username ? <span className="muted"> · @{account.username}</span> : null)}
          </strong>
          <small className="muted">
            {account.connected && account.connected_at
              ? `Conectada ${formatRelative(account.connected_at)}${account.checked_at ? ` · comprobada ${formatRelative(account.checked_at)}` : ''}`
              : (UNLOCKS[account.network] ?? 'De momento no se usa: todo lo de esta red funciona sin sesión.')}
          </small>
        </span>
        <span className={`account-badge ${account.status === 'ok' ? 'ok' : account.connected ? 'warn' : ''}`}>{status}</span>
        <div className="net-account-actions">
          {waiting ? (
            <button type="button" className="text-button" onClick={() => act('cancel', 'POST', `${base}/cancel`)}>
              Cancelar
            </button>
          ) : (
            <>
              {account.connected && (
                <button
                  type="button"
                  className="text-button"
                  disabled={Boolean(busy)}
                  onClick={() => act('check', 'POST', `${base}/check`)}
                >
                  {busy === 'check' ? 'Comprobando…' : 'Comprobar'}
                </button>
              )}
              {account.connected && (
                <button type="button" className="text-button danger" disabled={Boolean(busy)} onClick={() => setConfirming(true)}>
                  Desconectar
                </button>
              )}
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
              <button type="button" className="text-button" disabled={Boolean(busy)} onClick={() => setPasting(true)}>
                Pegar sesión
              </button>
              <PasteSession account={account} open={pasting} onClose={() => setPasting(false)} onDone={onChange} />
              <button
                type="button"
                className={account.status === 'ok' ? 'text-button' : 'primary-button small'}
                disabled={Boolean(busy)}
                onClick={() => act('connect', 'POST', `${base}/connect`)}
              >
                {busy === 'connect' ? 'Abriendo…' : account.connected ? 'Volver a conectar' : 'Conectar'}
              </button>
            </>
          )}
        </div>
      </div>

      {waiting && account.connect?.view === 'remote' && (
        <div className="net-account-login">
          <p className="account-waiting">
            Inicia sesión en la página de {account.name} de abajo, como siempre (con la verificación en dos pasos si la tienes). Es un
            Chrome del servidor: cuando entres, se guardará la sesión y se cerrará sola. Lo que escribes va a ese Chrome y no se guarda;
            fuera de casa, entra por Tailscale o HTTPS.
          </p>
          <RemoteLogin network={account.network} />
        </div>
      )}
      {waiting && account.connect?.view !== 'remote' && (
        <p className="account-waiting net-account-login">
          Se ha abierto una ventana de Chrome <strong>en el ordenador del servidor</strong>. Inicia sesión allí como siempre (con la
          verificación en dos pasos si la tienes). Cuando entres, la ventana se cerrará sola.
        </p>
      )}
      {finished && <p className="error-text net-account-login">{account.connect?.message}</p>}
      {error && <p className="error-text net-account-login">{error}</p>}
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

  // While a login window is open (and a bit after, until the @name is found), poll.
  const live = accounts?.some(
    (account) => account.connect?.status === 'waiting' || (account.connect?.status === 'connected' && !account.checked_at),
  )
  useEffect(() => {
    if (!live) return
    const timer = setInterval(load, 2000)
    return () => clearInterval(timer)
  }, [live, load])

  return (
    <>
      {error && <p className="error-text">No se pudieron cargar las cuentas: {error}</p>}
      <ul className="account-list">
        {accounts
          ?.filter((account) => UNLOCKS[account.network] || account.connected)
          .sort((a, b) => ORDER.indexOf(a.network) - ORDER.indexOf(b.network))
          .map((account) =>
            list?.elsewhere?.includes(account.network) ? (
              <ElsewhereRow key={account.network} account={account} />
            ) : (
              <AccountRow key={account.network} account={account} onChange={load} />
            ),
          )}
      </ul>
      <BrowserExtension />
      <details className="accounts-help">
        <summary>Cómo funciona y qué se guarda</summary>
        {list?.login === 'remote' ? (
          <p>
            Inicias sesión tú en la página oficial de la red, que se muestra aquí mismo desde un Chrome del servidor; la contraseña no se
            guarda en ningún sitio. La sesión queda en un perfil de Chrome propio dentro del volumen de datos, al que solo accede la
            aplicación.
          </p>
        ) : (
          <p>
            La contraseña la escribes tú en la página oficial de la red, en una ventana de Chrome que se abre en el ordenador del servidor:
            esta aplicación no la ve ni la guarda. La sesión queda en un perfil de Chrome propio, con las cookies cifradas por el llavero
            del sistema.
          </p>
        )}
        <p>Usa cuentas secundarias: el uso automatizado va contra las normas de estas redes y pueden bloquear la cuenta.</p>
      </details>
    </>
  )
}
