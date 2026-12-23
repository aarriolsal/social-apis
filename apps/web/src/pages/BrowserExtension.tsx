import { useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'

const ZIP = '/social-apis-extension.zip'

// The browser extension that sends the browser's session to this app in one click: where
// to get it, and how to install it in Chromium browsers and in Firefox.
export const BrowserExtension = () => {
  const [open, setOpen] = useState(false)
  return (
    <div className="extension-offer">
      <span>
        <strong>Extensión del navegador</strong>
        <small className="muted">Envía tu sesión de cada red a esta app con un clic, sin copiar cookies.</small>
      </span>
      <button type="button" className="secondary-button" onClick={() => setOpen(true)}>
        Instalar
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
          </section>
        </div>
      </Dialog>
    </div>
  )
}
