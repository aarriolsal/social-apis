// The bus's subjects: every name a service publishes or listens to is built here, so a typo
// is a type error and not a message nobody receives.

// A service's name on the bus: also its credential's name and its subjects' token.
export const SERVICE_NAME = /^[a-z][a-z0-9-]{0,31}$/

export const isServiceName = (value: unknown): value is string => typeof value === 'string' && SERVICE_NAME.test(value)

// The services that aren't a network (those are named after their id).
export const GATEWAY = 'gateway'
export const WATCHDOG = 'watchdog'
export const BACKUP_SERVICE = 'backup'
export const AUTH_SERVICE = 'auth'
export const USERS_SERVICE = 'users'

const checked = (service: string) => {
  if (!isServiceName(service)) throw new Error(`Not a service name: ${String(service)}`)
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
  // To the auth service: a token for another service (each asks only on its own subject).
  authToken: (service: string) => `rpc.auth.token.${checked(service)}`,
  authTokenRequests: 'rpc.auth.token.*',
  // The login: passwords, sessions, the second factor (contracts/login.ts), only the gateway.
  loginRequest: (action: string) => `rpc.auth.user.${action}`,
  loginRequests: 'rpc.auth.user.*',
  // Someone's sessions ended (signed out everywhere, disabled, new password): whoever keeps
  // sessions in memory forgets theirs. Not kept: a gateway that starts remembers none.
  sessionsRevoked: 'svc.auth.sessions-revoked',
  // Its public keys: asked for, and published whenever they change.
  authKeysRequest: 'rpc.auth.keys',
  authKeys: 'svc.auth.keys',
  // To the users service: one subject per action (contracts/users.ts).
  usersRequest: (action: string) => `rpc.users.${action}`,
  usersRequests: 'rpc.users.*',
  // What happened to the users (kept by JetStream, stream EVENTS).
  userEvent: (kind: string) => `evt.users.${kind}.v1`,
  userEvents: 'evt.users.>',
  events: 'evt.>',
  // Where each service gets its answers: its own, so no one reads another's.
  inbox: (service: string) => `_INBOX.${checked(service)}`,
} as const

// The service a heartbeat subject is from (null if it isn't one).
export const heartbeatService = (subject: string) => {
  const match = /^svc\.([^.]+)\.heartbeat$/.exec(subject)
  return match && isServiceName(match[1]) ? match[1] : null
}

// The service a token request comes from (null if it isn't one).
export const tokenRequester = (subject: string) => {
  const match = /^rpc\.auth\.token\.([^.]+)$/.exec(subject)
  return match && isServiceName(match[1]) ? match[1] : null
}
