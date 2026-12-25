import { useState, type FormEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { authError, changePassword, signOut } from '../lib/session'
import { t } from '../lib/i18n'

const ChangePassword = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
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
          <label className="auth-field">
            <span>{t('auth.currentPassword')}</span>
            <input
              className="admin-input"
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
            />
          </label>
          <label className="auth-field">
            <span>{t('auth.newPassword')}</span>
            <input
              className="admin-input"
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={next}
              onChange={(event) => setNext(event.target.value)}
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

// «Seguridad» of the profile's settings: one's password, and signing out of this browser.
export const ProfileSecurity = () => {
  const [changing, setChanging] = useState(false)
  return (
    <section className="profile-card" aria-labelledby="settings-security">
      <h2 id="settings-security">{t('settings.security')}</h2>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('auth.password')}</strong>
          <small className="muted">{t('settings.passwordNote')}</small>
        </div>
        <button type="button" className="secondary-button" onClick={() => setChanging(true)}>
          {t('auth.changePassword')}
        </button>
      </div>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('auth.signOut')}</strong>
          <small className="muted">{t('settings.signOutNote')}</small>
        </div>
        <button type="button" className="secondary-button" onClick={() => void signOut().finally(() => window.location.assign('/'))}>
          {t('auth.signOut')}
        </button>
      </div>
      <ChangePassword open={changing} onClose={() => setChanging(false)} />
    </section>
  )
}
