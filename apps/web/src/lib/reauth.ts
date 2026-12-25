// Proving who one is again before something dangerous: when the server answers
// `reauth_required`, whatever sent the request waits here while the dialog (ReauthDialog, in
// the layout) asks for the password and code; then it's sent again, or given up.

type Listener = (ask: { resolve: (confirmed: boolean) => void }) => void

let listener: Listener | null = null
let pending: Promise<boolean> | null = null

export const onReauthRequest = (handle: Listener) => {
  listener = handle
  return () => {
    if (listener === handle) listener = null
  }
}

// One dialog for however many requests ask at once.
export const requestReauth = (): Promise<boolean> => {
  if (!listener) return Promise.resolve(false)
  const ask = listener
  pending ??= new Promise<boolean>((resolve) => ask({ resolve })).finally(() => {
    pending = null
  })
  return pending
}
