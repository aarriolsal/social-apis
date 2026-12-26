// What a service's environment says about the bus and itself. Read when asked (the tests
// change it), checked like every configuration (`readConfig`).
import { readConfig } from '@social-apis/runtime'

export const serviceKitConfig = () =>
  readConfig((env) => ({
    natsUrl: env.string('NATS_URL', undefined),
    natsSeedFile: env.string('NATS_NKEY_FILE', undefined),
    // Which copy this is (its container's name if not set).
    instanceId: env.string('INSTANCE_ID', undefined),
    version: env.string('APP_VERSION', 'dev'),
    port: env.port('PORT', 3000),
  }))
