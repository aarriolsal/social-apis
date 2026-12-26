import { useState } from 'react'
import { Dialog } from '../components/Dialog'
import { t } from '../lib/i18n'
import { hasTotp, refreshSession, signOut } from '../lib/session'
import { useCurrentUser } from '../lib/user'
import { ChangePassword, DisableTotp } from './ProfileSecurityDialogs'
import { Extensions, Sessions } from './ProfileSessions'
import { TotpSetup } from './TotpSetup'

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
