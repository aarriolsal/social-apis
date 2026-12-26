// How a user signs in, as an administrator manages it: a link to choose a password, taking
// away a lost second factor and ending their sessions.
import { useState, type ReactNode } from 'react'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { adminApi, type Credentials } from '../lib/admin'
import { apiSend, type ApiError } from '../lib/api'
import { formatDate } from '../lib/format'
import { t } from '../lib/i18n'
import type { AppUser } from '../lib/me'

// One thing about how they sign in, with what can be done about it.
const Row = ({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) => (
  <div className="settings-row">
    <div className="settings-text">
      <strong>{title}</strong>
      <small className="muted">{note}</small>
    </div>
    {children}
  </div>
)

type ResetLink = { url: string; expires_at: string }

// The link, shown only this once: the server keeps no copy of it.
const ResetLinkDialog = ({ link, username, onClose }: { link: ResetLink | null; username: string; onClose: () => void }) => (
  <Dialog open={link !== null} onClose={onClose} title={t('adminUsers.linkTitle', { username })} size="small">
    {link && (
      <div className="auth-steps">
        <p>{t('adminUsers.linkHint', { date: formatDate(link.expires_at) })}</p>
        <code className="auth-secret">{link.url}</code>
        <div className="auth-actions">
          <button type="button" className="primary-button" onClick={() => void navigator.clipboard?.writeText(link.url)}>
            {t('auth.copyCodes')}
          </button>
        </div>
      </div>
    )}
  </Dialog>
)

// How they sign in: whether they have a password and a second factor; a link for them to
// choose a password (shown once, here), and taking away a second factor they lost.
// Signing them out everywhere, after asking (once done, until the page reloads).
const EndSessions = ({ user, onError }: { user: AppUser; onError: (error: string) => void }) => {
  const [ending, setEnding] = useState(false)
  const [ended, setEnded] = useState(false)
  return (
    <Row title={t('adminUsers.sessionsTitle')} note={t('adminUsers.endSessionsHint')}>
      <button type="button" className="secondary-button danger" disabled={ended} onClick={() => setEnding(true)}>
        {t('adminUsers.endSessions')}
      </button>
      <ConfirmDialog
        open={ending}
        title={t('adminUsers.endSessions')}
        confirmLabel={t('adminUsers.endSessions')}
        danger
        onConfirm={() =>
          void apiSend('POST', adminApi.endSessions(user.id))
            .then(() => setEnded(true))
            .catch((caught: ApiError) => onError(caught.message))
        }
        onCancel={() => setEnding(false)}
      >
        <p>{t('adminUsers.endSessionsHint')}</p>
      </ConfirmDialog>
    </Row>
  )
}

export const Access = ({ user, credentials, onChanged }: { user: AppUser; credentials: Credentials; onChanged: () => void }) => {
  const [link, setLink] = useState<ResetLink | null>(null)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const makeLink = () =>
    apiSend<ResetLink>('POST', adminApi.resetLink(user.id))
      .then((made) => {
        setError(null)
        setLink(made)
      })
      .catch((caught: ApiError) => setError(caught.message))
  const removeTotp = () =>
    apiSend('POST', adminApi.removeTotp(user.id))
      .then(onChanged)
      .catch((caught: ApiError) => setError(caught.message))
  if (!credentials) return null
  return (
    <section className="admin-card">
      <header>
        <h2>{t('adminUsers.access')}</h2>
      </header>
      <Row title={t('auth.password')} note={credentials.password ? t('adminUsers.hasPassword') : t('adminUsers.noPassword')}>
        <button type="button" className="secondary-button" disabled={Boolean(user.disabled_at)} onClick={() => void makeLink()}>
          {credentials.password ? t('adminUsers.resetLink') : t('adminUsers.firstLink')}
        </button>
      </Row>
      <Row
        title={t('adminUsers.secondFactor')}
        note={credentials.totp ? t('adminUsers.hasTotp') : user.role === 'admin' ? t('adminUsers.totpPending') : t('adminUsers.noTotp')}
      >
        {credentials.totp && (
          <button type="button" className="secondary-button danger" onClick={() => setRemoving(true)}>
            {t('adminUsers.removeTotp')}
          </button>
        )}
      </Row>
      <EndSessions user={user} onError={setError} />
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <ResetLinkDialog
        link={link}
        username={user.username}
        onClose={() => {
          setLink(null)
          onChanged()
        }}
      />
      <ConfirmDialog
        open={removing}
        title={t('adminUsers.removeTotpTitle', { username: user.username })}
        confirmLabel={t('adminUsers.removeTotp')}
        danger
        onConfirm={() => void removeTotp()}
        onCancel={() => setRemoving(false)}
      >
        <p>{t('adminUsers.removeTotpHint')}</p>
      </ConfirmDialog>
    </section>
  )
}
