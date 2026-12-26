// The events that must not be lost (a user deleted…), kept by JetStream in the stream EVENTS
// for a week: a service that was stopped gets what it missed when it comes back. Each
// consumer is durable and named after its service (its NATS permissions only let it use its
// own); a message is acknowledged only after its handler did its work, and one that failed
// comes back a while later. Handlers must be idempotent: an event can arrive twice.

import {
  AckPolicy,
  DeliverPolicy,
  jetstream,
  jetstreamManager,
  RetentionPolicy,
  StorageType,
  type JetStreamManager,
} from '@nats-io/jetstream'
import type { NatsConnection } from '@nats-io/transport-node'
import { EVENTS_STREAM_CONFIG, parseJson } from '@social-apis/contracts'
import { log as rootLog } from '@social-apis/runtime'
import type { Bus } from './bus'

const log = rootLog.child({ component: 'events' })

const nanos = (ms: number) => ms * 1_000_000

const manager = (connection: NatsConnection) => jetstreamManager(connection, { checkAPI: false })

// Makes sure the stream exists (only creates it: a different one is left as it is and said).
export const ensureEventStream = async (jsm: JetStreamManager) => {
  try {
    await jsm.streams.info(EVENTS_STREAM_CONFIG.name)
  } catch {
    await jsm.streams.add({
      name: EVENTS_STREAM_CONFIG.name,
      subjects: [...EVENTS_STREAM_CONFIG.subjects],
      retention: RetentionPolicy.Limits,
      storage: StorageType.File,
      max_age: nanos(EVENTS_STREAM_CONFIG.max_age_ms),
      max_bytes: EVENTS_STREAM_CONFIG.max_bytes,
      duplicate_window: nanos(EVENTS_STREAM_CONFIG.duplicate_window_ms),
      num_replicas: 1,
    })
  }
}

// Publishes an event and waits until JetStream has it. `id`: the same event sent again (after
// a failure) is kept only once.
export const publishEvent = async (bus: Pick<Bus, 'connection'>, subject: string, data: unknown, id: string) => {
  const connection = await bus.connection()
  const js = jetstream(connection)
  try {
    await js.publish(subject, JSON.stringify(data), { msgID: id, timeout: 5000 })
  } catch {
    // No stream yet (the first time): make it, and try again once.
    await ensureEventStream(await manager(connection))
    await js.publish(subject, JSON.stringify(data), { msgID: id, timeout: 5000 })
  }
}

export type EventHandler = (subject: string, data: unknown) => Promise<void>

// A wait before a failed event comes back, and before trying again to consume after the bus
// or the stream failed.
const RETRY_MS = 10_000

// Consumes `filter` with the durable consumer named after `bus.service`, for ever (across
// reconnections and the stream not existing yet) until the returned function is called.
export const consumeEvents = (bus: Pick<Bus, 'service' | 'connection'>, filter: string, handle: EventHandler, retryMs = RETRY_MS) => {
  let stopped = false
  let current: { stop: () => void } | null = null
  void (async () => {
    while (!stopped) {
      try {
        const connection = await bus.connection()
        const jsm = await manager(connection)
        await ensureEventStream(jsm)
        await jsm.consumers.add(EVENTS_STREAM_CONFIG.name, {
          durable_name: bus.service,
          filter_subject: filter,
          ack_policy: AckPolicy.Explicit,
          deliver_policy: DeliverPolicy.All,
          ack_wait: nanos(30_000),
          max_deliver: -1,
        })
        const consumer = await jetstream(connection).consumers.get(EVENTS_STREAM_CONFIG.name, bus.service)
        const messages = await consumer.consume({ max_messages: 20 })
        current = { stop: () => messages.stop() }
        for await (const message of messages) {
          try {
            await handle(message.subject, parseJson(message.data))
            message.ack()
          } catch (error) {
            log.error('Event failed; it will come back', { subject: message.subject, error })
            message.nak(retryMs)
          }
        }
      } catch (error) {
        if (!stopped) log.error('Events: trying again', { retry_s: retryMs / 1000, error })
      }
      if (!stopped) await Bun.sleep(retryMs)
    }
  })()
  return () => {
    stopped = true
    current?.stop()
  }
}
