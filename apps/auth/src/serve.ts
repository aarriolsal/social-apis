// The auth service's side of the bus: tokens to whoever may have them and the public keys to
// anyone, and the keys published whenever they change. Who asks for a token is told by the
// subject (each service may only ask on its own, docker-compose's NATS permissions).

import { parseTokenRequest, subjects, tokenRequester } from '@social-apis/contracts'
import type { Bus } from '@social-apis/service-kit'
import { RefusedToken, type Issuer } from './keys'
import { log } from '@social-apis/runtime'

export const ROTATE_CHECK_MS = 60_000

export const serveAuth = (bus: Pick<Bus, 'publish' | 'subscribe' | 'onConnect'>, issuer: Issuer, rotateCheckMs = ROTATE_CHECK_MS) => {
  const publishKeys = () => bus.publish(subjects.authKeys, issuer.keySet())
  // On connecting (and again after the bus comes back): whoever kept tokens from before a
  // restart learns they're no good and asks again.
  bus.onConnect(publishKeys)

  const stopKeys = bus.subscribe(subjects.authKeysRequest, ({ respond }) => respond(issuer.keySet()))

  const stopTokens = bus.subscribe(subjects.authTokenRequests, ({ subject, data, respond }) => {
    const requester = tokenRequester(subject)
    const request = parseTokenRequest(data)
    if (!requester || !request) return respond({ ok: false, error: 'Not a valid token request' })
    issuer.issue(requester, request).then(
      (result) => respond({ ok: true, result }),
      (error: unknown) => {
        // Never the token: only who asked for what.
        if (error instanceof RefusedToken) log.warn('Refused a token', { reason: error.message })
        else log.error('Could not sign a token', { error })
        respond({ ok: false, error: error instanceof RefusedToken ? error.message : 'Could not sign the token' })
      },
    )
  })

  const rotation = setInterval(
    () =>
      void issuer
        .rotate()
        .then((changed) => {
          if (changed) {
            log.info('Signing keys rotated')
            publishKeys()
          }
        })
        .catch((error: unknown) => log.error('Could not rotate the signing keys', { error })),
    rotateCheckMs,
  )

  return () => {
    clearInterval(rotation)
    stopKeys()
    stopTokens()
  }
}
