import { expect, test } from 'bun:test'
import { NETWORK_APIS } from '@social-apis/networks'

// Read once, on import: each case in its own process, with its own environment.
const read = async (env: Record<string, string>) => {
  const run = Bun.spawn(
    [
      'bun',
      '-e',
      `import { config } from '${import.meta.dir}/../src/config'; console.log(JSON.stringify({ ...config, networkServices: [...config.networkServices] }))`,
    ],
    { env: { PATH: process.env.PATH ?? '', HOME: process.env.HOME ?? '', ...env }, stdout: 'pipe', stderr: 'pipe' },
  )
  const [out, err] = [await new Response(run.stdout).text(), await new Response(run.stderr).text()]
  return { code: await run.exited, config: out ? JSON.parse(out) : null, err }
}

test('defaults: every network inside, the jobs off', async () => {
  const { config } = await read({})
  expect(config).toMatchObject({ port: 3001, networkServices: [], jobs: { worker: false, paceMs: 3000 }, contentRetentionDays: 365 })
})

test('networks apart, from the template or each its own', async () => {
  const { config } = await read({ NETWORK_SERVICE_URL: 'http://{id}:3000/', X_SERVICE_URL: 'http://elsewhere:3103' })
  const services = new Map<string, string>(config.networkServices)
  expect(services.size).toBe(NETWORK_APIS.length)
  expect(services.get('x')).toBe('http://elsewhere:3103')
  expect(services.get('tiktok')).toBe('http://tiktok:3000')
})

test('every problem at once, and it does not start', async () => {
  const { code, err } = await read({ PORT: 'x', JOBS_PACE_MS: '0', JOBS_WORKER: 'yes' })
  expect(code).not.toBe(0)
  expect(err).toContain('PORT')
  expect(err).toContain('JOBS_PACE_MS')
  expect(err).toContain('JOBS_WORKER')
})
