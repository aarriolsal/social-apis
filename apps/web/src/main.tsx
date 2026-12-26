// The language first: other modules make their texts when they load.
import './lib/i18n'
// Shared styles first: each network's own (imported by its definition) go after them.
import './styles/base.css'
import './styles/components.css'
import './styles/app.css'
import './styles/pages.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { loadAccess } from './lib/access'
import { appConfig, loadConfig } from './lib/config'
import { startMediaCopies } from './lib/mediaCopies'
import { loadSession } from './lib/session'

const container = document.getElementById('root')
if (!container) throw new Error('index.html has no #root')
const root = createRoot(container)
const session = await loadSession()

// Without a session (or to set up the second factor, or with a reset link): only the sign-in.
if (window.location.pathname === '/reset' || (session.login && (!session.signed_in || session.needs_totp))) {
  const { SignInApp } = await import('./app/SignInApp')
  root.render(
    <StrictMode>
      <SignInApp session={session} />
    </StrictMode>,
  )
} else {
  // What an administrator turned off and what the user's role allows, before the networks'
  // list is made (when App loads).
  await Promise.all([loadConfig(), loadAccess()])
  if (appConfig().media_copies) startMediaCopies()
  const { App } = await import('./app/App')
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
