// The heartbeat: every few seconds each service tells the watchdog it's alive, how much
// memory it uses and whether what it depends on works. On shutting down it sends one last
// beat (`stopping`), so a stop on purpose isn't mistaken for a crash.

import {
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_VERSION,
  subjects,
  type Checks,
  type Heartbeat,
  type HeartbeatState,
  type ServiceHttp,
} from '@social-apis/contracts'

// What it depends on, each a function that says whether it works (a slow one counts as not).
// `undefined`: not known yet (still opening): left out rather than taken for a failure.
type CheckFn = () => boolean | undefined | Promise<boolean | undefined>
export type CheckFns = Record<string, CheckFn>

const CHECK_TIMEOUT_MS = 2000

// The checks of this process: whoever opens something it depends on (the database) registers
// how to tell it works, and the heartbeat runs them all.
const registered: CheckFns = {}
export const registerCheck = (name: string, check: CheckFn) => {
  registered[name] = check
}
export const registeredChecks = () => registered

export const runChecks = async (checks: CheckFns, timeoutMs = CHECK_TIMEOUT_MS): Promise<Checks> => {
  const results = await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      let timer: Timer | undefined
      const late = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs)
      })
      const ok = await Promise.race([Promise.resolve().then(check), late]).catch(() => false)
      clearTimeout(timer)
      return [name, ok === undefined ? undefined : ok === true] as const
    }),
  )
  return Object.fromEntries(results.filter((result): result is readonly [string, boolean] => result[1] !== undefined))
}

export type HeartbeatIdentity = {
  service: string
  instance: string
  version: string
  startedAt: Date
  intervalMs: number
  // Its routes, if it has any (contracts/registry.ts).
  http?: ServiceHttp
}

export const buildHeartbeat = (identity: HeartbeatIdentity, state: HeartbeatState, checks: Checks, now: Date): Heartbeat => {
  const memory = process.memoryUsage()
  return {
    v: HEARTBEAT_VERSION,
    service: identity.service,
    instance: identity.instance,
    state,
    version: identity.version,
    started_at: identity.startedAt.toISOString(),
    at: now.toISOString(),
    interval_ms: identity.intervalMs,
    memory: { rss: memory.rss, heap: memory.heapUsed },
    checks,
    ...(identity.http ? { http: identity.http } : {}),
  }
}

export const startHeartbeat = ({
  publish,
  checks = registeredChecks,
  now = () => new Date(),
  ...identity
}: Omit<HeartbeatIdentity, 'intervalMs'> & {
  intervalMs?: number
  publish: (subject: string, beat: Heartbeat) => void
  // Read on every beat: what's registered later (a database opened after starting) counts.
  checks?: CheckFns | (() => CheckFns)
  now?: () => Date
}) => {
  const who: HeartbeatIdentity = { ...identity, intervalMs: identity.intervalMs ?? HEARTBEAT_INTERVAL_MS }
  const subject = subjects.heartbeat(who.service)
  const beat = async (state: HeartbeatState) =>
    publish(subject, buildHeartbeat(who, state, await runChecks(typeof checks === 'function' ? checks() : checks), now()))

  let beating = false
  const tick = () => {
    // A slow check doesn't pile beats up.
    if (beating) return
    beating = true
    void beat('running').finally(() => {
      beating = false
    })
  }
  tick()
  const timer = setInterval(tick, who.intervalMs)
  return {
    beatNow: () => beat('running'),
    // The last beat: shutting down on purpose.
    stop: async () => {
      clearInterval(timer)
      await beat('stopping')
    },
  }
}
