import { useSearchParams } from 'react-router'

// Some parameters by name (empty or null: removed), or a change made to a copy of them.
export type ParamsChange = Record<string, string | null | undefined> | ((next: URLSearchParams) => void)

// The URL's parameters, and a way to change some of them keeping the rest, without a new
// entry in the history (filters and tabs, not navigation).
export const useUpdateParams = () => {
  const [params, setParams] = useSearchParams()
  const update = (change: ParamsChange) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (typeof change === 'function') change(next)
        else
          for (const [key, value] of Object.entries(change)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }
        return next
      },
      { replace: true },
    )
  return [params, update] as const
}
