// Runs only in the user's app (the address typed in the popup): tells its page that the
// extension is installed, and which version, so «Cuentas» can say so. Reads nothing.
'use strict'

const version = (globalThis.browser ?? globalThis.chrome).runtime.getManifest().version
const mark = () => {
  document.documentElement.dataset.socialApisExtension = version
  document.dispatchEvent(new CustomEvent('social-apis-extension', { detail: version }))
}
// At document_start there may be no <html> yet.
if (document.documentElement) mark()
else document.addEventListener('readystatechange', mark, { once: true })
