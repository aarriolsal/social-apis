import { useEffect, useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'

const ZIP = '/social-apis-extension.zip'

// The extension's version, if it's installed in this browser: its content script marks the
// page (`<html data-social-apis-extension>`) as soon as it loads, or later with an event.
const installedVersion = () => document.documentElement.dataset.socialApisExtension ?? null

const useInstalledExtension = () => {
  const [version, setVersion] = useState(installedVersion)
  useEffect(() => {
    const update = () => setVersion(installedVersion())
    document.addEventListener('social-apis-extension', update)
    update()
    return () => document.removeEventListener('social-apis-extension', update)
  }, [])
  return version
}

// The browser extension that sends the browser's session to this app in one click: whether
// it's installed here, where to get it, and how to install it in Chromium browsers and in Firefox.
export const BrowserExtension = () => {
  const [open, setOpen] = useState(false)
  const installed = useInstalledExtension()
  return (
    <div className="extension-offer">
      <span>
        <strong>
          Extensión del navegador
          {installed && <span className="account-badge ok">Instalada · v{installed}</span>}
        </strong>
        <small className="muted">
          {installed
            ? 'Inicia sesión en la web de la red y pulsa su icono en la barra del navegador para enviar la sesión aquí.'
            : 'Envía tu sesión de cada red a esta app con un clic, sin copiar cookies.'}
        </small>
      </span>
      <button type="button" className={installed ? 'text-button' : 'secondary-button'} onClick={() => setOpen(true)}>
        {installed ? 'Reinstalar' : 'Instalar'}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Extensión «Social APIs: enviar sesión»"
        size="small"
        footer={
          <a className="primary-button" href={ZIP} download>
            <Icon name="download" size={16} /> Descargar
          </a>
        }
      >
        <div className="extension-steps">
          <section>
            <h3>Chrome, Edge, Brave, Opera, Vivaldi</h3>
            <ol>
              <li>Descarga el zip y descomprímelo en una carpeta que vayas a conservar.</li>
              <li>
                Abre <code>chrome://extensions</code> y activa el <strong>modo de desarrollador</strong>.
              </li>
              <li>
                Pulsa <strong>Cargar descomprimida</strong> y elige esa carpeta.
              </li>
            </ol>
          </section>
          <section>
            <h3>Firefox</h3>
            <ol>
              <li>
                Abre <code>about:debugging#/runtime/this-firefox</code>.
              </li>
              <li>
                Pulsa <strong>Cargar complemento temporal</strong> y elige el zip.
              </li>
            </ol>
            <p className="muted">
              Firefox la quita al cerrarse: para dejarla fija hay que firmarla en Mozilla o usar Firefox Developer Edition.
            </p>
          </section>
          <section>
            <h3>Usarla</h3>
            <p>
              Pulsa su icono, escribe la dirección de esta app, <code>{window.location.origin}</code>, y dale permiso. Luego, con la sesión
              iniciada en la red, pulsa <strong>Enviar</strong>.
            </p>
            <p className="muted">Desde que la abres por primera vez con esta dirección, aquí sale como instalada.</p>
          </section>
        </div>
      </Dialog>
    </div>
  )
}
