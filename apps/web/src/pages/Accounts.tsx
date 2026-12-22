import { useCallback, useEffect, useState, type FormEvent } from 'react'
import type { AccountStatus } from '@social-apis/browser/api-types'
import { RemoteLogin } from '../components/RemoteLogin'
import { ACCOUNTS_PATH, apiSend, invalidate } from '../lib/api'
import { formatRelative } from '../lib/format'
import { NetworkMark } from '../components/NetworkMark'
import { NETWORKS } from '../networks'

// What an account adds in each network. Networks not listed use none: their card only
// shows up if one was connected before, to be able to disconnect it.
const UNLOCKS: Record<string, string> = {
  x: 'Búsqueda de posts y personas en X (Destacados, Recientes, Personas, Multimedia).',
  tiktok: 'Búsqueda de vídeos y usuarios en TikTok (lo demás funciona sin cuenta).',
}

type AccountsList = { accounts: AccountStatus[]; login: 'window' | 'remote'; elsewhere?: string[] }

const ORDER = NETWORKS.map((network) => network.id)

const fetchAccounts = async (): Promise<AccountsList> => {
  const response = await fetch(ACCOUNTS_PATH)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

// A network whose account lives in another instance: nothing to connect here.
const ElsewhereCard = ({ account }: { account: AccountStatus }) => (
  <article className="account-card">
    <header>
      <h2 className="account-title">
        <NetworkMark network={{ id: account.network, name: account.name }} size={22} /> {account.name}
      </h2>
      <span className="account-badge">En el ordenador</span>
    </header>
    <p className="muted">{UNLOCKS[account.network]}</p>
    <p>
      Esta instancia le pide a la del ordenador (la que corre fuera de Docker) lo que en {account.name} necesita navegador, así
      que la cuenta se conecta allí, en su página «Cuentas».
    </p>
  </article>
)

const AccountCard = ({ account, onChange }: { account: AccountStatus; onChange: () => void }) => {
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

  return (
    <article className={`account-card${waiting && account.connect?.view === 'remote' ? ' remote' : ''}`}>
      <header>
        <h2 className="account-title">
        <NetworkMark network={{ id: account.network, name: account.name }} size={22} /> {account.name}
      </h2>
        <span className={`account-badge ${account.status === 'ok' ? 'ok' : account.connected ? 'warn' : ''}`}>
          {waiting ? 'Esperando login…' : account.status === 'ok' ? 'Conectada' : account.status === 'expired' ? 'Sesión caducada' : 'Sin conectar'}
        </span>
      </header>
      <p className="muted">{UNLOCKS[account.network] ?? 'De momento no se usa: todo lo de esta red funciona sin sesión.'}</p>

      {account.connected && (
        <p>
          {account.username ? <strong>@{account.username}</strong> : <span>Cuenta con ID {account.user_id ?? '¿?'}</span>}
          {account.connected_at && <span className="muted"> · conectada {formatRelative(account.connected_at)}</span>}
          {account.checked_at && <span className="muted"> · comprobada {formatRelative(account.checked_at)}</span>}
        </p>
      )}

      {waiting && account.connect?.view === 'remote' && (
        <>
          <p className="account-waiting">
            Inicia sesión en la página de {account.name} de abajo, como siempre (con la verificación en dos pasos si la tienes).
            Es un Chrome del servidor: cuando entres, se guardará la sesión y se cerrará sola. Lo que escribes va a ese Chrome
            y no se guarda; fuera de casa, entra por Tailscale o HTTPS.
          </p>
          <RemoteLogin network={account.network} />
        </>
      )}
      {waiting && account.connect?.view !== 'remote' && (
        <p className="account-waiting">
          Se ha abierto una ventana de Chrome <strong>en el ordenador del servidor</strong>. Inicia sesión allí como siempre
          (con la verificación en dos pasos si la tienes). Cuando entres, la ventana se cerrará sola.
        </p>
      )}
      {finished && <p className="error-text">{account.connect?.message}</p>}
      {error && <p className="error-text">{error}</p>}

      <div className="profile-actions">
        {waiting ? (
          <button type="button" className="text-button" onClick={() => act('cancel', 'POST', `${base}/cancel`)}>
            Cancelar
          </button>
        ) : (
          <button type="button" className="primary-button" disabled={Boolean(busy)} onClick={() => act('connect', 'POST', `${base}/connect`)}>
            {busy === 'connect' ? 'Abriendo…' : account.connected ? 'Volver a conectar' : 'Conectar'}
          </button>
        )}
        {account.connected && !waiting && (
          <>
            <button type="button" className="text-button" disabled={Boolean(busy)} onClick={() => act('check', 'POST', `${base}/check`)}>
              {busy === 'check' ? 'Comprobando…' : 'Comprobar'}
            </button>
            <button
              type="button"
              className="text-button danger"
              disabled={Boolean(busy)}
              onClick={() => {
                if (window.confirm(`¿Desconectar ${account.name}? Se borrará la sesión guardada.`)) void act('disconnect', 'DELETE', base)
              }}
            >
              Desconectar
            </button>
          </>
        )}
      </div>
    </article>
  )
}

const PasswordForm = () => {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await apiSend('POST', '/api/auth/password', { current, password })
      setMessage({ ok: true, text: 'Contraseña cambiada. Las demás sesiones se han cerrado.' })
      setCurrent('')
      setPassword('')
    } catch (caught) {
      setMessage({ ok: false, text: caught instanceof Error ? caught.message : String(caught) })
    }
  }

  return (
    <form className="password-form" onSubmit={submit}>
      <label>
        Contraseña actual
        <input type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required />
      </label>
      <label>
        Nueva contraseña
        <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={10} required />
      </label>
      <button type="submit" className="primary-button">
        Cambiar contraseña
      </button>
      {message && <p className={message.ok ? 'muted' : 'error-text'}>{message.text}</p>}
    </form>
  )
}

export const AccountsPage = () => {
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
    <div className="accounts-page">
      <header className="page-header">
        <h1>Cuentas</h1>
        {list?.login === 'remote' ? (
          <p className="muted">
            Threads e Instagram funcionan sin cuenta; X y TikTok la necesitan solo para buscar. Inicias sesión tú en la página oficial de la red,
            que se muestra aquí mismo desde un Chrome del servidor; la contraseña no se guarda en ningún sitio. La sesión queda
            en un perfil de Chrome propio dentro del volumen de datos, al que solo accede la aplicación.
          </p>
        ) : (
          <p className="muted">
            Threads e Instagram funcionan sin cuenta; X y TikTok la necesitan solo para buscar. La contraseña la escribes tú en la página oficial
            de la red, en una ventana de Chrome que se abre en el ordenador del servidor: esta aplicación no la ve ni la guarda.
            La sesión queda en un perfil de Chrome propio, con las cookies cifradas por el llavero del sistema.
          </p>
        )}
        <p className="hint-inline muted">
          Usa cuentas secundarias: el uso automatizado va contra las normas de estas redes y pueden bloquear la cuenta.
        </p>
      </header>

      {error && <p className="error-text">No se pudieron cargar las cuentas: {error}</p>}
      <div className="account-grid">
        {accounts
          ?.filter((account) => UNLOCKS[account.network] || account.connected)
          .sort((a, b) => ORDER.indexOf(a.network) - ORDER.indexOf(b.network))
          .map((account) =>
            list?.elsewhere?.includes(account.network) ? (
              <ElsewhereCard key={account.network} account={account} />
            ) : (
              <AccountCard key={account.network} account={account} onChange={load} />
            ),
          )}
      </div>

      <h2 className="section-title">Contraseña de la aplicación</h2>
      <PasswordForm />
    </div>
  )
}
