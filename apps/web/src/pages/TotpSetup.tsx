import { useEffect, useState, type FormEvent } from 'react'
import { authError, beginTotp, confirmTotp, qrImage } from '../lib/session'
import { t } from '../lib/i18n'

// Setting up the second factor: the QR code for an authenticator app (or its secret, to type
// it), a code from the app to confirm, and the recovery codes, shown once. `onDone` when they
// say they've kept them.
export const TotpSetup = ({ onDone }: { onDone: () => void }) => {
  const [secret, setSecret] = useState<{ qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [recovery, setRecovery] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    beginTotp().then(setSecret, (failure: unknown) => setError(authError(failure)))
  }, [])

  const confirm = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      setRecovery((await confirmTotp(code)).recovery_codes)
    } catch (failure) {
      setError(authError(failure))
    } finally {
      setBusy(false)
    }
  }

  if (recovery)
    return (
      <div className="auth-steps">
        <p>{t('auth.recoveryIntro')}</p>
        <ul className="auth-recovery">
          {recovery.map((each) => (
            <li key={each}>
              <code>{each}</code>
            </li>
          ))}
        </ul>
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={() => void navigator.clipboard?.writeText(recovery.join('\n'))}>
            {t('auth.copyCodes')}
          </button>
          <button type="button" className="primary-button" onClick={onDone}>
            {t('auth.keptCodes')}
          </button>
        </div>
      </div>
    )

  return (
    <form className="auth-steps" onSubmit={(event) => void confirm(event)}>
      <p>{t('auth.totpIntro')}</p>
      {secret && (
        <div className="auth-qr">
          <img src={qrImage(secret.qr)} alt={t('auth.qrAlt')} width={200} height={200} />
          <details>
            <summary>{t('auth.cantScan')}</summary>
            <code className="auth-secret">{secret.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
          </details>
        </div>
      )}
      <label className="auth-field">
        <span>{t('auth.code')}</span>
        <input
          className="admin-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          required
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </label>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy || !secret}>
        {t('auth.confirmCode')}
      </button>
    </form>
  )
}
