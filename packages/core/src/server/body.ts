// What a request sends, read as what it is: data from outside, never trusted as typed. Each
// route then checks the fields it uses (`typeof`, or a `parse…` that returns null).
import type { Context } from 'hono'

export type Body = Record<string, unknown>

export const isBody = (value: unknown): value is Body => typeof value === 'object' && value !== null && !Array.isArray(value)

// The request's JSON (null if it has none or it isn't JSON).
export const readJson = async (context: Context): Promise<unknown> => {
  try {
    const value: unknown = await context.req.json()
    return value
  } catch {
    return null
  }
}

// The request's JSON object; an empty one for anything else, so every field is just missing.
export const readBody = async (context: Context): Promise<Body> => {
  const value = await readJson(context)
  return isBody(value) ? value : {}
}
