// What a network answers, read as the shape its types.ts describes (see rawData in core).

import { rawData } from '../index'

export { rawData }

// Its answer, read as JSON (fails if it isn't).
export const rawJson = async <T>(response: Response): Promise<T> => rawData<T>(await response.json())

// Its answer as JSON, or null if it isn't JSON (an error page).
export const rawJsonOrNull = async <T>(response: Response): Promise<T | null> => {
  const data: unknown = await response.json().catch(() => null)
  return data === null ? null : rawData<T>(data)
}
