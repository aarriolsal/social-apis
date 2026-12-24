import { useState } from 'react'
import type { AccountStatus } from '@social-apis/accounts/api-types'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { ACCOUNTS_PATH, ApiError, apiSend, invalidate } from '../lib/api'

// Whether a cookie name shows up in what was pasted (header, JSON or cookies.txt).
const mentions = (text: string, name: string) => new RegExp(`(^|[\\s;"\\t])${name}(=|"|\\t)`).test(text)

// Connects an account with the session of the user's own browser: they copy its cookies
// (the `cookie` header, a cookie extension's JSON or cookies.txt) and paste them here.
export const PasteSession = ({
  account,
  open,
  onClose,
  onDone,
}: {
  account: AccountStatus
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
      await apiSend('POST', `${ACCOUNTS_PATH}/${account.network}/session`, { cookies: text })
      invalidate('/api/')
      setText('')
      onDone()
      onClose()
    } catch (caught) {
      const body = caught instanceof ApiError ? caught.message : String(caught)
      setError(
        body.startsWith('Missing cookies')
          ? `Faltan cookies de ${account.domain}: ${body.replace('Missing cookies: ', '')}`
          : body.includes('did not accept')
            ? `${account.name} no ha aceptado la sesión. Comprueba que la copiaste con la sesión iniciada; algunas redes piden verificar el inicio desde un sitio nuevo.`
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
      title={`Pegar sesión de ${account.name}`}
      footer={
        <>
          <button type="button" className="secondary-button" onClick={close}>
            Cancelar
          </button>
          <button type="button" className="primary-button" disabled={!ready || saving} onClick={() => void submit()}>
            {saving ? 'Comprobando…' : 'Conectar'}
          </button>
        </>
      }
    >
      <div className="paste-session">
        <ol className="paste-steps">
          <li>
            Abre <strong>{account.domain}</strong> en tu navegador con la sesión iniciada.
          </li>
          <li>
            <kbd>F12</kbd> → <strong>Red</strong> → recarga → pulsa una petición a {account.domain} → en los encabezados de la solicitud,
            copia el valor de <code>cookie</code>.
          </li>
          <li>Pégalo aquí. También vale el JSON de una extensión como Cookie-Editor o un cookies.txt.</li>
        </ol>
        <p className="paste-note muted">Con la extensión de la app (debajo de las cuentas) no hace falta: se envía con un clic.</p>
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
        <ul className="paste-needed" aria-label="Cookies necesarias">
          {account.session_cookies.map((name) => (
            <li key={name} className={found.includes(name) ? 'account-badge ok' : 'account-badge outline'}>
              {found.includes(name) && <Icon name="check" size={12} />} {name}
            </li>
          ))}
        </ul>
        <p className="paste-note muted">
          Para que dure, cópiala de una ventana de incógnito y ciérrala sin cerrar sesión: si cierras sesión, deja de valer aquí también.
        </p>
        {error && <p className="error-text">{error}</p>}
      </div>
    </Dialog>
  )
}
