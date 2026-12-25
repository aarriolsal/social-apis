import { useState, type FormEvent } from 'react'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { Async } from '../components/States'
import { invalidate, useApi } from '../lib/api'
import { formatDate, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import {
  authError,
  changePassword,
  describeAgent,
  disableTotp,
  endOtherSessions,
  endSession,
  EXTENSIONS_PATH,
  hasTotp,
  pairExtension,
  refreshSession,
  revokeExtension,
  SESSIONS_PATH,
  signOut,
  type ExtensionItem,
  type SessionItem,
} from '../lib/session'
import { useCurrentUser } from '../lib/user'
import { TotpSetup } from './TotpSetup'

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

// Turning one's second factor off: the password and a code from the app.
const DisableTotp = ({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) => {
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
        <label className="auth-field">
          <span>{t('auth.password')}</span>
          <input
            className="admin-input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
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

const SecondFactor = () => {
  const user = useCurrentUser()
  const [on, setOn] = useState(hasTotp)
  const [setting, setSetting] = useState(false)
  const [disabling, setDisabling] = useState(false)
  const refresh = () => void refreshSession().then((state) => setOn(state.totp))
  const required = user.role === 'admin'
  return (
    <div className="settings-row">
      <div className="settings-text">
        <strong>{t('adminUsers.secondFactor')}</strong>
        <small className="muted">{on ? (required ? t('security.totpRequired') : t('security.totpOn')) : t('security.totpNote')}</small>
      </div>
      {on ? (
        !required && (
          <button type="button" className="secondary-button danger" onClick={() => setDisabling(true)}>
            {t('security.totpOff')}
          </button>
        )
      ) : (
        <button type="button" className="secondary-button" onClick={() => setSetting(true)}>
          {t('security.totpSetUp')}
        </button>
      )}
      <Dialog open={setting} onClose={() => setSetting(false)} title={t('auth.totpTitle')} size="small">
        {setting && (
          <TotpSetup
            onDone={() => {
              setSetting(false)
              refresh()
            }}
          />
        )}
      </Dialog>
      <DisableTotp open={disabling} onClose={() => setDisabling(false)} onDone={refresh} />
    </div>
  )
}

const when = (date: string) => formatRelative(date)

// «Your sessions»: where they're signed in, ending one or every other.
const Sessions = () => {
  const [attempt, setAttempt] = useState(0)
  const state = useApi<{ sessions: SessionItem[] }>(SESSIONS_PATH, attempt)
  const [ending, setEnding] = useState(false)
  const reload = () => {
    invalidate(SESSIONS_PATH)
    setAttempt((count) => count + 1)
  }
  return (
    <section className="profile-card" aria-labelledby="settings-sessions">
      <h2 id="settings-sessions">{t('security.sessions')}</h2>
      <p className="muted">{t('security.sessionsNote')}</p>
      <Async state={state} rows={2}>
        {({ sessions }) => (
          <>
            <ul className="security-list">
              {sessions.map((session) => (
                <li key={session.id}>
                  <Icon name="monitor" size={18} />
                  <span className="security-who">
                    <strong>
                      {describeAgent(session.agent) ?? t('security.unknownBrowser')}
                      {session.current && <span className="account-badge outline">{t('security.thisOne')}</span>}
                    </strong>
                    <small className="muted">
                      {t('security.lastUsed', { when: when(session.last_used_at) })} ·{' '}
                      {t('security.since', { date: formatDate(session.created_at) })}
                      {session.amr.includes('otp') ? ` · ${t('security.withCode')}` : ''}
                    </small>
                  </span>
                  {!session.current && (
                    <button type="button" className="secondary-button" onClick={() => void endSession(session.id).then(reload)}>
                      {t('security.end')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {sessions.length > 1 && (
              <div className="auth-actions">
                <button type="button" className="secondary-button danger" onClick={() => setEnding(true)}>
                  {t('security.endOthers')}
                </button>
              </div>
            )}
          </>
        )}
      </Async>
      <ConfirmDialog
        open={ending}
        title={t('security.endOthersTitle')}
        confirmLabel={t('security.endOthers')}
        danger
        onConfirm={() => void endOtherSessions().then(reload)}
        onCancel={() => setEnding(false)}
      >
        <p>{t('security.endOthersHint')}</p>
      </ConfirmDialog>
    </section>
  )
}

// The browser extension, paired with a code (for a browser where the app isn't open, or
// Firefox): the paired ones and revoking them.
const Extensions = () => {
  const [attempt, setAttempt] = useState(0)
  const state = useApi<{ extensions: ExtensionItem[] }>(EXTENSIONS_PATH, attempt)
  const [pairing, setPairing] = useState<{ code: string; expires_at: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = () => {
    invalidate(EXTENSIONS_PATH)
    setAttempt((count) => count + 1)
  }
  return (
    <section className="profile-card" aria-labelledby="settings-extensions">
      <h2 id="settings-extensions">{t('security.extensions')}</h2>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('security.pair')}</strong>
          <small className="muted">{t('security.pairNote')}</small>
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={() =>
            void pairExtension().then(
              (made) => {
                setError(null)
                setPairing(made)
              },
              (failure: unknown) => setError(authError(failure)),
            )
          }
        >
          {t('security.pairButton')}
        </button>
      </div>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <Async state={state} rows={1}>
        {({ extensions }) =>
          extensions.length ? (
            <ul className="security-list">
              {extensions.map((extension) => (
                <li key={extension.id}>
                  <Icon name="link" size={18} />
                  <span className="security-who">
                    <strong>{describeAgent(extension.agent) ?? t('security.unknownBrowser')}</strong>
                    <small className="muted">
                      {t('security.paired', { date: formatDate(extension.created_at) })} ·{' '}
                      {t('security.lastUsed', { when: when(extension.last_used_at) })}
                    </small>
                  </span>
                  <button type="button" className="secondary-button danger" onClick={() => void revokeExtension(extension.id).then(reload)}>
                    {t('security.revoke')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('security.noExtensions')}</p>
          )
        }
      </Async>
      <Dialog
        open={pairing !== null}
        onClose={() => {
          setPairing(null)
          reload()
        }}
        title={t('security.pairTitle')}
        size="small"
      >
        {pairing && (
          <div className="auth-steps">
            <p>{t('security.pairSteps')}</p>
            <code className="pairing-code">{pairing.code}</code>
            <small className="muted">{t('security.pairExpires', { when: formatDate(pairing.expires_at) })}</small>
          </div>
        )}
      </Dialog>
    </section>
  )
}

// «Seguridad» of the profile's settings: password, second factor, sessions, the extension and
// signing out of this browser.
export const ProfileSecurity = () => {
  const [changing, setChanging] = useState(false)
  return (
    <>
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
        <SecondFactor />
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
      <Sessions />
      <Extensions />
    </>
  )
}
