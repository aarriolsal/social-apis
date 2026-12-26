// The connection to the bus (NATS), with this service's own credential: an NKey whose seed is
// a secret file (NATS_NKEY_FILE). The server only knows its public key and checks it with a
// challenge, so the seed never travels. Without NATS_URL there's no bus and the service works
// as before (development, the tests); every caller must cope with `null`.

import { readFileSync } from 'node:fs'
import { connect, nkeyAuthenticator, type NatsConnection } from '@nats-io/transport-node'
import { parseJson, subjects } from '@social-apis/contracts'
import { log as rootLog } from '@social-apis/runtime'
import { serviceKitConfig } from './config'

const log = rootLog.child({ component: 'bus' })

export type BusMessage = { subject: string; data: unknown; respond: (answer: unknown) => void }

export type Bus = {
  service: string
  // Sends now if connected; otherwise drops it (what goes this way can be lost: heartbeats).
  publish: (subject: string, data: unknown) => void
  // Asks and waits for one answer; fails if nobody answers in time.
  request: (subject: string, data: unknown, timeoutMs: number) => Promise<unknown>
  // Listens (also across reconnections) until the returned function is called.
  subscribe: (subject: string, handler: (message: BusMessage) => void) => () => void
  connected: () => boolean
  // Called on connecting and on every reconnection (to say «here I am» at once).
  onConnect: (handler: () => void) => void
  // The connection, once there is one (for JetStream, events.ts).
  connection: () => Promise<NatsConnection>
  // Sends what's pending and closes.
  close: () => Promise<void>
}

const encode = (data: unknown) => new TextEncoder().encode(JSON.stringify(data))

// A user seed: «SU» and 56 more base32 characters.
const SEED = /^SU[A-Z2-7]{56}$/

export const readSeed = (path: string) => {
  const seed = readFileSync(path, 'utf8').trim()
  if (!SEED.test(seed)) throw new Error(`${path} is not an NKey user seed`)
  return new TextEncoder().encode(seed)
}

// The service's own NKey seed, or null (it then runs without the bus).
const credential = (service: string, seedFile: string | undefined) => {
  try {
    if (!seedFile) throw new Error('NATS_NKEY_FILE is not set')
    return readSeed(seedFile)
  } catch (error) {
    // Never the seed itself: only that it couldn't be read.
    log.error('No credential: running without the bus', { service, error })
    return null
  }
}

// Connects for good: started before NATS, or NATS restarted, it keeps trying. `connected` runs
// on connecting and on every reconnection.
const openConnection = async ({
  service,
  url,
  seed,
  connected,
}: {
  service: string
  url: string
  seed: Uint8Array
  connected: () => void
}) => {
  const opened = await connect({
    servers: url,
    name: service,
    authenticator: nkeyAuthenticator(seed),
    // Answers only to its own inbox, the one its permissions let it read.
    inboxPrefix: subjects.inbox(service),
    waitOnFirstConnect: true,
    maxReconnectAttempts: -1,
    reconnectTimeWait: 2000,
  })
  log.info('Connected', { service, server: opened.getServer() })
  // After the subscriptions asked for before connecting are in place (they start once this
  // resolves), so what's sent on connecting can already be heard, by this service too.
  setTimeout(connected, 0)
  void (async () => {
    for await (const status of opened.status()) {
      if (status.type === 'disconnect' || status.type === 'reconnect' || status.type === 'error') {
        log.warn(`Bus ${status.type}`, 'error' in status && status.error ? { error: status.error } : {})
      }
      if (status.type === 'reconnect') connected()
    }
  })()
  return opened
}

// Subscriptions once connected. One the server refused (its permissions) is over: it's tried
// again after `retryMs`, in case the server's configuration is being updated.
const subscriber =
  (ready: Promise<NatsConnection>, retryMs: number): Bus['subscribe'] =>
  (subject, handler) => {
    let stopped = false
    let unsubscribe = () => {}
    let retry: Timer | undefined
    const start = (opened: NatsConnection) => {
      if (stopped || opened.isClosed()) return
      const subscription = opened.subscribe(subject, {
        callback: (error, message) => {
          if (error) {
            log.error('Subscription refused; trying again', { subject, retry_s: retryMs / 1000, error })
            clearTimeout(retry)
            retry = setTimeout(() => start(opened), retryMs)
            return
          }
          handler({
            subject: message.subject,
            data: parseJson(message.data),
            respond: (answer) => void message.respond(encode(answer)),
          })
        },
      })
      unsubscribe = () => subscription.unsubscribe()
    }
    void ready.then(start)
    return () => {
      stopped = true
      clearTimeout(retry)
      unsubscribe()
    }
  }

export const connectBus = ({
  service,
  url = serviceKitConfig().natsUrl,
  seedFile = serviceKitConfig().natsSeedFile,
  retryMs = 30_000,
}: {
  service: string
  url?: string
  seedFile?: string
  // A subscription the server refused (permissions not updated yet) is tried again after this.
  retryMs?: number
}): Bus | null => {
  if (!url) return null
  const seed = credential(service, seedFile)
  if (!seed) return null

  let connection: NatsConnection | null = null
  const connectHandlers: (() => void)[] = []
  const connected = () => {
    for (const handler of connectHandlers) handler()
  }
  const ready = openConnection({ service, url, seed, connected }).then((opened) => {
    connection = opened
    return opened
  })
  ready.catch((error: unknown) => log.error('Could not connect', { error }))

  const open = () => (connection && !connection.isClosed() ? connection : null)

  return {
    service,
    publish: (subject, data) => {
      const current = open()
      if (current && !current.isDraining()) current.publish(subject, encode(data))
    },
    request: async (subject, data, timeoutMs) => {
      const current = open()
      if (!current) throw new Error('Bus not connected')
      const answer = await current.request(subject, encode(data), { timeout: timeoutMs })
      return parseJson(answer.data)
    },
    subscribe: subscriber(ready, retryMs),
    connected: () => open() !== null,
    onConnect: (handler) => void connectHandlers.push(handler),
    connection: () => ready,
    close: async () => {
      const current = open()
      if (current) await current.drain().catch(() => current.close())
    },
  }
}
