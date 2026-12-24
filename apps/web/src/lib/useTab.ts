import { useUpdateParams } from './useUpdateParams'

export type Tab<T extends string> = { id: T; label: string }

// Tabs stored in the URL (?tab=..., or ?<param>=...) so a view can be shared or reloaded.
export function useTab<T extends string>(tabs: Tab<T>[], param = 'tab') {
  const [params, update] = useUpdateParams()
  const current = tabs.find((tab) => tab.id === params.get(param))?.id ?? tabs[0].id

  // The first tab is the default: it leaves the URL without the parameter.
  const select = (id: T) => update({ [param]: id === tabs[0].id ? null : id })

  return [current, select] as const
}
