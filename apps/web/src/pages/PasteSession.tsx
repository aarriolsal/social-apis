import { Trans } from 'react-i18next'
import { useState } from 'react'
import type { AccountStatus } from '@social-apis/accounts/api-types'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { ACCOUNTS_PATH, ApiError, apiSend, invalidate } from '../lib/api'
import { t } from '../lib/i18n'

// Whether a cookie name shows up in what was pasted (header, JSON or cookies.txt).
const mentions = (text: string, name: string) => new RegExp(`(^|[\\s;"\\t])${name}(=|"|\\t)`).test(text)

// Connects an account with the session of the user's own browser: they copy its cookies
// (the `cookie` header, a cookie extension's JSON or cookies.txt) and paste them here.
export const PasteSession = ({
  account,
  base = ACCOUNTS_PATH,
  open,
  onClose,
  onDone,
}: {
  account: AccountStatus
  // Whose: the user's own, or another's from the administration.
  base?: string
  open: boolean
  onClose: () => void
  onDone: () => void
}) => {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const found = account.session_cookies.filter((name) => mentions(text, name))
  const ready = text.trim().length > 0 && found.length === account.session_cookies.length

  const close = () => {
    // What was pasted is the session: it doesn't stay around in the page.
    setText('')
    setError(null)
    onClose()
  }

  const submit = async () => {
    setSaving(true)
    setError(null)
    try {
      await apiSend('POST', `${base}/${account.network}/session`, { cookies: text })
      invalidate('/api/')
      setText('')
      onDone()
      onClose()
    } catch (caught) {
      const body = caught instanceof ApiError ? (caught.detail ?? caught.message) : String(caught)
      setError(
        body.startsWith('Missing cookies')
          ? t('paste.missingCookies', { domain: account.domain, names: body.replace('Missing cookies: ', '') })
          : body.includes('did not accept')
            ? t('paste.notAccepted', { network: account.name })
            : caught instanceof ApiError
              ? caught.message
              : body,
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('paste.title', { network: account.name })}
      footer={
        <>
          <button type="button" className="secondary-button" onClick={close}>
            {t('common.cancel')}
          </button>
          <button type="button" className="primary-button" disabled={!ready || saving} onClick={() => void submit()}>
            {saving ? t('paste.checking') : t('paste.connect')}
          </button>
        </>
      }
    >
      <div className="paste-session">
        <ol className="paste-steps">
          <li>
            <Trans
              i18nKey="paste.step1"
              values={{ domain: account.domain }}
              components={{ strong: <strong />, code: <code />, kbd: <kbd /> }}
            />
          </li>
          <li>
            <Trans
              i18nKey="paste.step2"
              values={{ domain: account.domain }}
              components={{ strong: <strong />, code: <code />, kbd: <kbd /> }}
            />
          </li>
          <li>{t('paste.step3')}</li>
        </ol>
        <p className="paste-note muted">{t('paste.extensionNote')}</p>
        <textarea
          className="paste-input"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            setError(null)
          }}
          placeholder={account.session_cookies.map((name) => `${name}=…`).join('; ')}
          spellCheck={false}
          autoComplete="off"
          rows={5}
        />
        <ul className="paste-needed" aria-label={t('paste.needed')}>
          {account.session_cookies.map((name) => (
            <li key={name} className={found.includes(name) ? 'account-badge ok' : 'account-badge outline'}>
              {found.includes(name) && <Icon name="check" size={12} />} {name}
            </li>
          ))}
        </ul>
        <p className="paste-note muted">{t('paste.lastNote')}</p>
        {error && <p className="error-text">{error}</p>}
      </div>
    </Dialog>
  )
}
