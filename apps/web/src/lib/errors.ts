// The message of an error, or of whatever was thrown, as text (to show it).
export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))
