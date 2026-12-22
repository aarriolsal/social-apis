import { describe, expect, test } from 'bun:test'
import { threadsCatalog } from './endpoints'
import { threadsRoutes } from './routes'

describe('threadsCatalog', () => {
  // The catalog route itself ('/') is not described in the catalog.
  const routes = threadsRoutes.routes
    .filter((route) => route.path !== '/')
    .map((route) => `${route.method} ${route.path}`)
    .sort()
  const documented = threadsCatalog.endpoints.map((endpoint) => `${endpoint.method} ${endpoint.path}`).sort()

  test('describes every route, and only those', () => {
    expect(documented).toEqual(routes)
  })

  test('lists the path params each route uses', () => {
    for (const endpoint of threadsCatalog.endpoints) {
      const pathParams = [...endpoint.path.matchAll(/:(\w+)/g)].map((match) => match[1])
      const declared = endpoint.params.filter((param) => param.in === 'path').map((param) => param.name)
      expect(declared).toEqual(pathParams)
    }
  })
})
