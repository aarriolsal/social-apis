// The bus's subjects: every name a service publishes or listens to is built here, so a typo
// is a type error and not a message nobody receives.

// A service's name on the bus: also its credential's name and its subjects' token.
export const SERVICE_NAME = /^[a-z][a-z0-9-]{0,31}$/

export const isServiceName = (value: unknown): value is string => typeof value === 'string' && SERVICE_NAME.test(value)

// The services that aren't a network (those are named after their id).
export const GATEWAY = 'gateway'
export const WATCHDOG = 'watchdog'
export const BACKUP_SERVICE = 'backup'

const checked = (service: string) => {
  if (!isServiceName(service)) throw new Error(`Not a service name: ${service}`)
  return service
}

export const subjects = {
  // Every service, every few seconds: that it's alive and how it is.
  heartbeat: (service: string) => `svc.${checked(service)}.heartbeat`,
  // Every service's heartbeat (what the watchdog listens to).
  anyHeartbeat: 'svc.*.heartbeat',
  // Everything a service may publish about itself.
  ownSubjects: (service: string) => `svc.${checked(service)}.>`,
  // The watchdog just started: every service beats at once, so it knows them all right away.
  watchdogStarted: 'svc.watchdog.started',
  // The watchdog's answer to «how is everything».
  watchdogStatus: 'rpc.watchdog.status',
  watchdogRequests: 'rpc.watchdog.>',
  // To the backup service: make a copy now, delete one.
  backupCreate: 'rpc.backup.create',
  backupDelete: 'rpc.backup.delete',
  backupRequests: 'rpc.backup.>',
  // Where each service gets its answers: its own, so no one reads another's.
  inbox: (service: string) => `_INBOX.${checked(service)}`,
} as const

// The service a heartbeat subject is from (null if it isn't one).
export const heartbeatService = (subject: string) => {
  const match = /^svc\.([^.]+)\.heartbeat$/.exec(subject)
  return match && isServiceName(match[1]) ? match[1] : null
}
