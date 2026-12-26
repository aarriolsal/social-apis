// What every service does around its own work: joins the bus with its credential, beats,
// and shuts down cleanly (last beat, pending messages sent, its own resources closed).

import { hostname } from 'node:os'
import { subjects, type ServiceHttp } from '@social-apis/contracts'
import { log, nameService } from '@social-apis/runtime'
import { connectBus, type Bus } from './bus'
import { serviceKitConfig } from './config'
import { registeredChecks, startHeartbeat, type CheckFns } from './heartbeat'

export type RunningService = { name: string; bus: Bus | null; stop: () => Promise<void> }

// Which copy this is: its container's name (kept across restarts, different for each
// replica), or INSTANCE_ID.
export const instanceId = () => serviceKitConfig().instanceId ?? hostname()

export const startService = ({
  name,
  checks,
  onStop,
  exitOnSignal = true,
  http,
}: {
  name: string
  // Its HTTP routes, announced in every beat so the gateway forwards to them.
  http?: ServiceHttp
  checks?: CheckFns
  // Closes what the service holds (its database, its browserless clients…).
  onStop?: () => Promise<unknown>
  exitOnSignal?: boolean
}): RunningService => {
  nameService(name)
  const bus = connectBus({ service: name })
  const heartbeat = bus
    ? startHeartbeat({
        service: name,
        instance: instanceId(),
        version: serviceKitConfig().version,
        startedAt: new Date(),
        http,
        publish: bus.publish,
        // Those given here and those registered by what the service opened.
        checks: () => ({ ...registeredChecks(), ...checks }),
      })
    : null

  // Its first beat as soon as it can be heard (the one sent on starting is lost if the bus
  // wasn't there yet), and again after the bus comes back.
  if (bus && heartbeat) {
    bus.onConnect(() => void heartbeat.beatNow())
    // A watchdog that just started knows nobody yet.
    bus.subscribe(subjects.watchdogStarted, () => void heartbeat.beatNow())
  }

  let stopping: Promise<void> | null = null
  const stop = () =>
    (stopping ??= (async () => {
      await heartbeat?.stop().catch(() => {})
      await bus?.close().catch(() => {})
      await onStop?.().catch((error: unknown) => log.error('Could not close cleanly', { error }))
    })())

  if (exitOnSignal) {
    for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void stop().finally(() => process.exit(0)))
  }
  return { name, bus, stop }
}
