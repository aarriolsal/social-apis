import { useEffect, useState, type FormEvent } from 'react'
import { authError, checkReset, resetPassword } from '../lib/session'
import { t } from '../lib/i18n'

// The token is in the address's fragment (/reset#…): never sent to the server but here.
const tokenFromHash = () => window.location.hash.slice(1)

// The new password, twice; `onDone` once it's saved.
const ResetForm = ({ token, username, onDone }: { token: string; username: string; onDone: () => void }) => {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (password !== repeat) return setError(t('auth.errors.mismatch'))
    setBusy(true)
    setError(null)
    try {
      await resetPassword(token, password)
      onDone()
    } catch (failure) {
      setError(authError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="auth-steps" onSubmit={(event) => void submit(event)}>
      <p>{t('auth.resetFor', { username })}</p>
      {/* For password managers: whose password this is. */}
      <input type="text" autoComplete="username" value={username} readOnly hidden />
      <label className="auth-field">
        <span>{t('auth.newPassword')}</span>
        <input
          className="admin-input"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <small className="muted">{t('auth.passwordHint')}</small>
      </label>
      <label className="auth-field">
        <span>{t('auth.repeatPassword')}</span>
        <input
          className="admin-input"
          type="password"
          autoComplete="new-password"
          required
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
        />
      </label>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        {t('auth.savePassword')}
      </button>
    </form>
  )
}

// Choosing a password with the link an administrator made (24 hours, once). Then, to sign in.
export const ResetPasswordPage = () => {
  const [token] = useState(tokenFromHash)
  const [username, setUsername] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(() => !token)
  const [done, setDone] = useState(false)

  useEffect(() => {
    // Out of the address bar and the history once read.
    window.history.replaceState(null, '', '/reset')
    if (!token) return
    checkReset(token).then(
      (result) => setUsername(result.username),
      () => setInvalid(true),
    )
  }, [token])

  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <h1 id="auth-title">{t('auth.resetTitle')}</h1>
      {invalid ? (
        <p className="admin-error" role="alert">
          {t('auth.errors.invalid_token')}
        </p>
      ) : done ? (
        <div className="auth-steps">
          <p>{t('auth.resetDone')}</p>
          <a className="primary-button" href="/">
            {t('auth.signIn')}
          </a>
        </div>
      ) : username === null ? (
        <p className="muted">{t('common.loadingEllipsis')}</p>
      ) : (
        <ResetForm token={token} username={username} onDone={() => setDone(true)} />
      )}
    </section>
  )
}
