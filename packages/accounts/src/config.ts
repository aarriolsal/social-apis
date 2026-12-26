// Where the accounts' sessions are kept, from the environment. Read when asked (the tests
// change it), checked like every configuration (`readConfig`).
import { readConfig } from '@social-apis/runtime'

export const accountsConfig = () =>
  readConfig((env) => ({
    dataDir: env.string('DATA_DIR', undefined),
    xdgDataHome: env.string('XDG_DATA_HOME', undefined),
  }))
