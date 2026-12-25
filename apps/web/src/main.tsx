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
import { loadConfig } from './lib/config'

// What an administrator turned off and what the user's role allows, before the networks'
// list is made (when App loads).
await Promise.all([loadConfig(), loadAccess()])
const { App } = await import('./app/App')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
