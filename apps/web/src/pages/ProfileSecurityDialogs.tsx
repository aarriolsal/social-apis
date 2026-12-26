// The dialogs of the profile's security that ask for the password: changing it and turning the
// second factor off.
import { useState, type FormEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { t } from '../lib/i18n'
import { authError, changePassword, disableTotp } from '../lib/session'

// A password asked in a form, with what the browser may fill in (current or new one).
const PasswordField = ({
  label,
  autoComplete,
  value,
  onChange,
  minLength,
  hint,
}: {
  label: string
  autoComplete: 'current-password' | 'new-password'
  value: string
  onChange: (value: string) => void
  minLength?: number
  hint?: string
}) => (
  <label className="auth-field">
    <span>{label}</span>
    <input
      className="admin-input"
      type="password"
      autoComplete={autoComplete}
      minLength={minLength}
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
    {hint && <small className="muted">{hint}</small>}
  </label>
)

export const ChangePassword = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const close = () => {
    setCurrent('')
    setNext('')
    setRepeat('')
    setError(null)
    setDone(false)
    onClose()
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (next !== repeat) return setError(t('auth.errors.mismatch'))
    setBusy(true)
    setError(null)
    try {
      await changePassword(current, next)
      setDone(true)
    } catch (failure) {
      setError(authError(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={close} title={t('auth.changePassword')} size="small">
      {done ? (
        <div className="auth-steps">
          <p>{t('auth.passwordChanged')}</p>
          <button type="button" className="primary-button" onClick={close}>
            {t('common.close')}
          </button>
        </div>
      ) : (
        <form className="auth-steps" onSubmit={(event) => void submit(event)}>
          <PasswordField label={t('auth.currentPassword')} autoComplete="current-password" value={current} onChange={setCurrent} />
          <PasswordField
            label={t('auth.newPassword')}
            autoComplete="new-password"
            minLength={12}
            hint={t('auth.passwordHint')}
            value={next}
            onChange={setNext}
          />
          <PasswordField label={t('auth.repeatPassword')} autoComplete="new-password" value={repeat} onChange={setRepeat} />
          {error && (
            <p className="admin-error" role="alert">
              {error}
            </p>
          )}
          <div className="auth-actions">
            <button type="button" className="secondary-button" onClick={close}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {t('auth.savePassword')}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

// Turning one's second factor off: the password and a code from the app.
export const DisableTotp = ({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) => {
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const close = () => {
    setPassword('')
    setCode('')
    setError(null)
    onClose()
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await disableTotp(password, code.replace(/\s/g, ''))
      close()
      onDone()
    } catch (failure) {
      setError(authError(failure))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onClose={close} title={t('security.totpOff')} size="small">
      <form className="auth-steps" onSubmit={(event) => void submit(event)}>
        <p>{t('security.totpOffIntro')}</p>
        <PasswordField label={t('auth.password')} autoComplete="current-password" value={password} onChange={setPassword} />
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
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="secondary-button" onClick={close}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="primary-button danger" disabled={busy}>
            {t('security.totpOff')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
