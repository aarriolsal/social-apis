// What a service's environment says about its HTTP side. Read when asked (the tests change
// it), checked like every configuration (`readConfig`).
import { readConfig } from '@social-apis/runtime'

export const serverConfig = () =>
  readConfig((env) => ({
    port: env.int('PORT', 0, { min: 0, max: 65_535 }) || null,
    debug: env.flag('DEBUG'),
    // Development only: no token checks (refused if there is a bus).
    tokensOff: env.string('SERVICE_TOKENS', undefined) === 'off',
    natsUrl: env.string('NATS_URL', undefined),
  }))
