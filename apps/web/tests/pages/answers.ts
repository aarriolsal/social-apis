// The API as the pages' tests see it: each path (its start, without the query) answers what
// the test says (a function, to answer with a Response of its own: an error), and anything
// else is a 404. The pages ask through lib/api.ts, as always.
import { afterEach, spyOn } from 'bun:test'

export const answerPaths = () => {
  let restore = () => {}
  afterEach(() => restore())
  // A route answers JSON, or a Response of its own when given a function that makes it.
  return (routes: Record<string, object | string | number | boolean | null | (() => Response)>) => {
    const spy = spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost:3010')
      const found = Object.entries(routes).find(([path]) => url.pathname === path || `${url.pathname}${url.search}` === path)
      if (!found) return Response.json({ error: 'not_found' }, { status: 404 })
      const [, value] = found
      return typeof value === 'function' ? value() : Response.json(value)
    })
    restore = () => spy.mockRestore()
    return spy
  }
}
