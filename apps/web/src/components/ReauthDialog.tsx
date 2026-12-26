import { ApiError } from '../lib/api'
import { useEffect, useState, type FormEvent } from 'react'
import { onReauthRequest } from '../lib/reauth'
import { authError, confirmIdentity } from '../lib/session'
import { t } from '../lib/i18n'
import { Dialog } from './Dialog'

// Asks for the password (and the code, for whoever has a second factor) before something
// dangerous; the request that asked is sent again once it's confirmed (lib/reauth.ts).
export const ReauthDialog = () => {
  const [ask, setAsk] = useState<{ resolve: (confirmed: boolean) => void } | null>(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [needsCode, setNeedsCode] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => onReauthRequest(setAsk), [])

  const finish = (confirmed: boolean) => {
    ask?.resolve(confirmed)
    setAsk(null)
    setPassword('')
    setCode('')
    setError(null)
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await confirmIdentity(password, code.replace(/\s/g, '') || undefined)
      finish(true)
    } catch (failure) {
      // Without a code when they have a second factor: now they're asked for it.
      const reason = failure instanceof ApiError ? failure.code : null
      if (reason === 'invalid_code' && !code) setNeedsCode(true)
      else setError(reason === 'invalid_credentials' ? t('auth.wrongPassword') : authError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={ask !== null} onClose={() => finish(false)} title={t('auth.reauthTitle')} size="small">
      <form className="auth-steps" onSubmit={(event) => void submit(event)}>
        <p>{t('auth.reauthIntro')}</p>
        <label className="auth-field">
          <span>{t('auth.password')}</span>
          <input
            className="admin-input"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {needsCode && (
          <label className="auth-field">
            <span>{t('auth.code')}</span>
            <input
              className="admin-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={() => finish(false)}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="primary-button" disabled={busy}>
            {t('auth.confirmIt')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
