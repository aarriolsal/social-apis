// What an administrator turned off (/api/config): networks, which the app then doesn't show,
// and endpoints, marked in the Explorer. Loaded before the app (main.tsx), because the
// networks' list is made once, when its module loads.

import { ownAnswer } from './api'
// `media_copies`: whether the archive keeps copies of photos and videos (lib/mediaCopies.ts).
export type AppConfig = { disabled_networks: string[]; disabled_endpoints: string[]; media_copies?: boolean }

let config: AppConfig = { disabled_networks: [], disabled_endpoints: [], media_copies: false }

export const loadConfig = () =>
  fetch('/api/config')
    .then((response) => (response.ok ? response.json().then((data) => ownAnswer<AppConfig>(data)) : config))
    .then((loaded) => {
      config = loaded
    })
    .catch(() => undefined)

export const appConfig = () => config

export const isEndpointDisabled = (network: string, path: string) => config.disabled_endpoints.includes(`${network} ${path}`)
