// Where the user is signed in: their sessions and the paired browser extensions.
import { useState } from 'react'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { Async } from '../components/States'
import { invalidate, useApi } from '../lib/api'
import { formatDate, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import {
  authError,
  describeAgent,
  endOtherSessions,
  endSession,
  EXTENSIONS_PATH,
  pairExtension,
  revokeExtension,
  SESSIONS_PATH,
  type ExtensionItem,
  type SessionItem,
} from '../lib/session'

const when = (date: string) => formatRelative(date)

// «Your sessions»: where they're signed in, ending one or every other.
export const Sessions = () => {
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

// The code to type in the extension, while it lasts.
const PairingDialog = ({ pairing, onClose }: { pairing: { code: string; expires_at: string } | null; onClose: () => void }) => (
  <Dialog open={pairing !== null} onClose={onClose} title={t('security.pairTitle')} size="small">
    {pairing && (
      <div className="auth-steps">
        <p>{t('security.pairSteps')}</p>
        <code className="pairing-code">{pairing.code}</code>
        <small className="muted">{t('security.pairExpires', { when: formatDate(pairing.expires_at) })}</small>
      </div>
    )}
  </Dialog>
)

// The browser extension, paired with a code (for a browser where the app isn't open, or
// Firefox): the paired ones and revoking them.
export const Extensions = () => {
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
      <PairingDialog
        pairing={pairing}
        onClose={() => {
          setPairing(null)
          reload()
        }}
      />
    </section>
  )
}
