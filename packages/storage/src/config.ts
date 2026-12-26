// Where the storage (Garage, S3) is and this service's key for it, from the environment.
// Read when asked, checked like every configuration (`readConfig`).
import { readConfig } from '@social-apis/runtime'

export const storageConfig = () =>
  readConfig((env) => ({
    endpoint: env.url('S3_ENDPOINT', undefined),
    credentialsFile: env.string('S3_CREDENTIALS_FILE', undefined),
    region: env.string('S3_REGION', 'garage'),
  }))
