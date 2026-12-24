// That every network is wired everywhere it has to be: its package, its service, the web, its
// icon, docker-compose and, with an account, the extension. A step left out fails here, with
// what's missing (`bun run new-network` does them all).
import { describe, expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACCOUNT_NETWORKS } from '@social-apis/accounts'
import { NETWORK_APIS } from './index'

const ROOT = join(import.meta.dir, '../../..')
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const json = (path: string) => JSON.parse(read(path)) as Record<string, Record<string, string>>

const ids = NETWORK_APIS.map((api) => api.id)
const webIndex = read('apps/web/src/networks/index.ts')
const compose = read('docker-compose.yml')
const upcoming = read('apps/web/src/networks/upcoming.ts')

test('ids and ports are unique', () => {
  expect(new Set(ids).size).toBe(ids.length)
  const ports = NETWORK_APIS.map((api) => api.port)
  expect(new Set(ports).size).toBe(ports.length)
})

test('the web has exactly these networks', () => {
  const folders = readdirSync(join(ROOT, 'apps/web/src/networks'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  expect(folders.sort()).toEqual([...ids].sort())
})

describe.each(NETWORK_APIS)('$id', (api) => {
  const { id } = api

  test('its package and service', () => {
    expect(json(`packages/${id}/package.json`).name as unknown).toBe(`@social-apis/${id}`)
    expect(json('packages/networks/package.json').dependencies[`@social-apis/${id}`]).toBe('workspace:*')
    expect(existsSync(join(ROOT, `packages/${id}/src/server.ts`))).toBe(true)
    expect(api.port).toBeGreaterThan(3100)
  })

  test('where its photos and videos are (for «Descargar»)', () => {
    expect(api.mediaHosts.length).toBeGreaterThan(0)
  })

  test('its folder and definition in the web', () => {
    expect(read(`apps/web/src/networks/${id}/index.tsx`)).toContain(`id: '${id}'`)
    expect(webIndex).toMatch(new RegExp(`from '\\./${id}'`))
    expect(json('apps/web/package.json').devDependencies[`@social-apis/${id}`]).toBe('workspace:*')
  })

  test('its icon, and no longer «Próximamente»', () => {
    expect(existsSync(join(ROOT, `apps/web/public/networks/${id}.png`))).toBe(true)
    expect(upcoming).not.toContain(`id: '${id}'`)
  })

  test('its service in docker-compose.yml', () => {
    expect(compose).toContain(`\n  ${id}:\n`)
    expect(compose).toContain(`packages/${id}/src/server.ts`)
  })
})

describe.each(Object.entries(ACCOUNT_NETWORKS))('account of %s', (id, account) => {
  test('is a network whose service handles it', () => {
    expect(ids).toContain(id)
    expect(read(`packages/${id}/src/server.ts`)).toContain(`accountRoutesFor(['${id}'])`)
  })

  test('the extension can read its cookies', () => {
    const manifest = JSON.parse(read('apps/extension/manifest.json')) as { host_permissions: string[] }
    expect(manifest.host_permissions).toContain(`*://*.${account.domain}/*`)
  })
})
