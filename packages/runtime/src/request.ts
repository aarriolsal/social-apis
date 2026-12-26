// The request being answered, across awaits: its id goes in every log line written while
// answering it, and from the gateway on to the services it asks (`x-request-id`), so one
// request can be followed through all of them.
import { AsyncLocalStorage } from 'node:async_hooks'

export const REQUEST_ID_HEADER = 'x-request-id'

const requests = new AsyncLocalStorage<string>()

// What may come in the header: anything else is replaced by a new id (it ends up in logs).
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/

export const newRequestId = () => crypto.randomUUID()

export const validRequestId = (value: string | null | undefined): string | null => (value && REQUEST_ID.test(value) ? value : null)

export const runInRequest = <T>(id: string, run: () => T): T => requests.run(id, run)

export const currentRequestId = (): string | null => requests.getStore() ?? null
