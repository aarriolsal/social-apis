// Small checks for what comes from the bus: a message is data from another process, so it's
// read field by field and anything unexpected is refused (null), never trusted as typed.

export type Json = Record<string, unknown>

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
export const isText = (value: unknown, max = 200): value is string => typeof value === 'string' && value.length > 0 && value.length <= max
export const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0
export const isDate = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value))

// A message's body as JSON (null if it isn't).
export const parseJson = (data: Uint8Array | string): unknown => {
  try {
    return JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data))
  } catch {
    return null
  }
}
