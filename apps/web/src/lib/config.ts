// What an administrator turned off (/api/config): networks, which the app then doesn't show,
// and endpoints, marked in the Explorer. Loaded before the app (main.tsx), because the
// networks' list is made once, when its module loads.

export type AppConfig = { disabled_networks: string[]; disabled_endpoints: string[] }

let config: AppConfig = { disabled_networks: [], disabled_endpoints: [] }

export const loadConfig = () =>
  fetch('/api/config')
    .then((response) => (response.ok ? (response.json() as Promise<AppConfig>) : config))
    .then((loaded) => {
      config = loaded
    })
    .catch(() => undefined)

export const appConfig = () => config

export const isEndpointDisabled = (network: string, path: string) => config.disabled_endpoints.includes(`${network} ${path}`)
