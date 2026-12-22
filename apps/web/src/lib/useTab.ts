import { useSearchParams } from 'react-router'

export type Tab<T extends string> = { id: T; label: string }

// Tabs stored in the URL (?tab=..., or ?<param>=...) so a view can be shared or reloaded.
export function useTab<T extends string>(tabs: Tab<T>[], param = 'tab') {
  const [params, setParams] = useSearchParams()
  const current = tabs.find((tab) => tab.id === params.get(param))?.id ?? tabs[0].id

  const select = (id: T) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous)
        if (id === tabs[0].id) next.delete(param)
        else next.set(param, id)
        return next
      },
      { replace: true },
    )

  return [current, select] as const
}
