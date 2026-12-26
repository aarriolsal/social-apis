// What a network answers, as the shape its types.ts describes. That shape is what the network
// sends today, not a promise kept: every map.ts reads each field as optional and checks what it
// uses. This is the one cast that stands for all of them, so no client writes its own.
export const rawJson = async <T>(response: Response): Promise<T> => {
  const data: unknown = await response.json()
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the reason is above: map.ts trusts nothing of it
  return data as T
}
