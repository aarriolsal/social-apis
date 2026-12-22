import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { apiSend, AUTH_EVENT, invalidate } from '../lib/api'

type Me = { authenticated: boolean; setup_required: boolean }

const fetchMe = async (): Promise<Me> => (await fetch('/api/auth/me')).json()

// The app's login: nothing else loads until the server says this browser has a session.
export const AuthGate = ({ children }: { children: ReactNode }) => {
  const [me, setMe] = useState<Me | null>(null)
  const refresh = useCallback(() => {
    fetchMe()
      .then(setMe)
      .catch(() => setMe({ authenticated: false, setup_required: false }))
  }, [])

  useEffect(() => {
    refresh()
    const expired = () => {
      invalidate()
      refresh()
    }
    window.addEventListener(AUTH_EVENT, expired)
    return () => window.removeEventListener(AUTH_EVENT, expired)
  }, [refresh])

  if (!me) return null
  if (me.authenticated) return children
  return <LoginScreen setup={me.setup_required} onDone={refresh} />
}

const LoginScreen = ({ setup, onDone }: { setup: boolean; onDone: () => void }) => {
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (setup && password !== repeat) return setError('Las contraseñas no coinciden.')
    setBusy(true)
    setError(null)
    try {
      await apiSend('POST', setup ? '/api/auth/setup' : '/api/auth/login', setup ? { code: code.trim(), password } : { password })
      onDone()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <h1>Social APIs</h1>
        {setup ? (
          <>
            <p className="muted">
              Elige la contraseña de la aplicación. Para que nadie más en tu red pueda hacerlo antes que tú, pide también el
              código de configuración que aparece en el log del servidor.
            </p>
            <label>
              Código de configuración
              <input value={code} onChange={(event) => setCode(event.target.value)} placeholder="0000-0000" autoFocus required />
            </label>
          </>
        ) : (
          <p className="muted">Introduce la contraseña de la aplicación.</p>
        )}
        <label>
          Contraseña
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={setup ? 'new-password' : 'current-password'}
            minLength={setup ? 10 : undefined}
            autoFocus={!setup}
            required
          />
        </label>
        {setup && (
          <label>
            Repite la contraseña
            <input type="password" value={repeat} onChange={(event) => setRepeat(event.target.value)} autoComplete="new-password" required />
          </label>
        )}
        {error && <p className="error-text">{error}</p>}
        <button type="submit" className="primary-button" disabled={busy}>
          {busy ? 'Un momento…' : setup ? 'Guardar y entrar' : 'Entrar'}
        </button>
      </form>
    </main>
  )
}
