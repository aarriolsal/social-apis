import { ApiError } from '../lib/api'
import { useState, type FormEvent } from 'react'
import { authError, signIn, signInWithCode, signOut, type SessionState } from '../lib/session'
import { t } from '../lib/i18n'
import { TotpSetup } from './TotpSetup'

const enter = () => window.location.replace(window.location.pathname + window.location.search)

const Field = ({
  label,
  type = 'text',
  value,
  onChange,
  autoComplete,
  autoFocus,
  inputMode,
}: {
  label: string
  type?: string
  value: string
  onChange: (value: string) => void
  autoComplete: string
  autoFocus?: boolean
  inputMode?: 'numeric' | 'text'
}) => (
  <label className="auth-field">
    <span>{label}</span>
    <input
      className="admin-input"
      type={type}
      required
      value={value}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      inputMode={inputMode}
      onChange={(event) => onChange(event.target.value)}
    />
  </label>
)

// The second step: a code from the app, or one of the recovery codes.
const SecondStep = ({ onBack }: { onBack: () => void }) => {
  const [useRecovery, setUseRecovery] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await signInWithCode(useRecovery ? { recovery: code.trim() } : { code: code.replace(/\s/g, '') })
      enter()
    } catch (failure) {
      setError(authError(failure))
      if (failure instanceof ApiError && failure.code === 'expired') onBack()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="auth-steps" onSubmit={(event) => void submit(event)}>
      <p>{useRecovery ? t('auth.recoveryPrompt') : t('auth.codePrompt')}</p>
      <Field
        key={String(useRecovery)}
        label={useRecovery ? t('auth.recoveryCode') : t('auth.code')}
        value={code}
        onChange={setCode}
        autoComplete={useRecovery ? 'off' : 'one-time-code'}
        inputMode={useRecovery ? 'text' : 'numeric'}
        autoFocus
      />
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        {t('auth.continue')}
      </button>
      <button
        type="button"
        className="link-button"
        onClick={() => {
          setUseRecovery(!useRecovery)
          setCode('')
          setError(null)
        }}
      >
        {useRecovery ? t('auth.useApp') : t('auth.useRecovery')}
      </button>
    </form>
  )
}

const Password = ({ onTotp }: { onTotp: () => void }) => {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const result = await signIn(username.trim().replace(/^@/, ''), password)
      if (result.step === 'totp') onTotp()
      else enter()
    } catch (failure) {
      setError(authError(failure))
      setPassword('')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="auth-steps" onSubmit={(event) => void submit(event)}>
      <Field label={t('auth.username')} value={username} onChange={setUsername} autoComplete="username" autoFocus />
      <Field label={t('auth.password')} type="password" value={password} onChange={setPassword} autoComplete="current-password" />
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary-button" disabled={busy}>
        {t('auth.signIn')}
      </button>
    </form>
  )
}

// The page before the app: signing in (password, then the code if they have a second factor),
// or, for an administrator who hasn't set it up, setting it up before anything else.
export const SignInPage = ({ session }: { session: SessionState }) => {
  const [step, setStep] = useState<'password' | 'totp'>('password')

  if (session.signed_in && session.needs_totp)
    return (
      <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title">{t('auth.totpTitle')}</h1>
        <p className="muted">{t('auth.totpRequired')}</p>
        <TotpSetup onDone={enter} />
        <button type="button" className="link-button" onClick={() => void signOut().finally(enter)}>
          {t('auth.signOut')}
        </button>
      </section>
    )

  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <h1 id="auth-title">{t('auth.title')}</h1>
      {session.setup_needed && (
        <p className="auth-note">
          {t('auth.setupNeeded')} <code>docker compose exec auth bun run apps/auth/src/reset.ts admin</code>
        </p>
      )}
      {step === 'password' ? <Password onTotp={() => setStep('totp')} /> : <SecondStep onBack={() => setStep('password')} />}
    </section>
  )
}
