// Turning what comes from the networks or from raw queries into the values that are kept.

// bigint columns come back as strings from raw queries; figures fit in a number.
export const num = (value: unknown) => (value == null ? null : Number(value))

export const count = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null)
export const date = (value: string | null | undefined) => {
  const parsed = value ? new Date(value) : null
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null
}
