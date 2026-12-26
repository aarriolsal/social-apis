import { describe, expect, test } from 'bun:test'
import type { ApiEndpoint } from '@social-apis/core'
import { withDom } from '../dom'

const load = withDom(() => import('../../src/lib/explorer'))

const endpoint = {
  method: 'GET',
  path: '/users/:username',
  group: 'Perfiles',
  summary: 'Un perfil',
  params: [
    { name: 'username', in: 'path', description: '', example: 'NASA' },
    { name: 'cursor', in: 'query', description: '', example: '' },
  ],
  raw: true,
} as ApiEndpoint
const entry = { network: 'x', basePath: '/api/x', endpoint }

describe('the explorer’s pieces', () => {
  test('an endpoint’s id and the path to try it, with its values, the query given and ?raw', () => {
    const { buildPath, entryId, examples } = load()
    expect(entryId(entry)).toBe('x GET /users/:username')
    expect(examples(endpoint)).toEqual({ username: 'NASA', cursor: '' })
    expect(buildPath(entry, { username: 'a b' }, false)).toBe('/api/x/users/a%20b')
    expect(buildPath(entry, { username: 'NASA', cursor: 'c1' }, true)).toBe('/api/x/users/NASA?cursor=c1&raw=1')
    expect(buildPath({ ...entry, endpoint: { ...endpoint, path: '/', params: [] } }, {}, false)).toBe('/api/x')
  })

  test('sizes in words and code to ask for it', () => {
    const { formatBytes, snippet, SNIPPETS, STATUS_TEXT } = load()
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(snippet('curl', '/api/x')).toBe("curl '/api/x'")
    expect(snippet('js', '/api/x')).toContain("fetch('/api/x')")
    expect(snippet('python', '/api/x')).toContain("requests.get('/api/x')")
    expect(SNIPPETS.map((item) => item.id)).toEqual(['curl', 'js', 'python'])
    expect(STATUS_TEXT[404]).toBeTruthy()
  })
})
