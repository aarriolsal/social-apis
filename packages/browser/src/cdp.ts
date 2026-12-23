// Minimal Chrome DevTools Protocol client over the browser's WebSocket.

type Message = {
  id?: number
  method?: string
  params?: Record<string, unknown>
  sessionId?: string
  result?: unknown
  error?: { message: string }
}
type Listener = (method: string, params: Record<string, unknown>, sessionId?: string) => void

export class Cdp {
  private nextId = 0
  private readonly pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  private readonly listeners = new Set<Listener>()
  readonly closed: Promise<void>

  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as Message
      if (message.id != null) {
        const waiting = this.pending.get(message.id)
        this.pending.delete(message.id)
        if (message.error) waiting?.reject(new Error(message.error.message))
        else waiting?.resolve(message.result)
      } else if (message.method) {
        for (const listener of this.listeners) listener(message.method, message.params ?? {}, message.sessionId)
      }
    })
    this.closed = new Promise((resolve) => {
      ws.addEventListener('close', () => {
        for (const waiting of this.pending.values()) waiting.reject(new Error('Browser closed'))
        this.pending.clear()
        resolve()
      })
    })
  }

  static connect(url: string) {
    return new Promise<Cdp>((resolve, reject) => {
      const ws = new WebSocket(url)
      ws.addEventListener('open', () => resolve(new Cdp(ws)), { once: true })
      ws.addEventListener('error', () => reject(new Error('Could not connect to the browser')), { once: true })
    })
  }

  get isOpen() {
    return this.ws.readyState === WebSocket.OPEN
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    if (!this.isOpen) return Promise.reject(new Error('Browser closed'))
    const id = ++this.nextId
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  }

  onEvent(listener: Listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  close() {
    this.ws.close()
  }
}

export type Cookie = { name: string; value: string; domain: string; expires: number }

// A tab, driven through its own CDP session.
export class Page {
  constructor(
    private readonly cdp: Cdp,
    private readonly sessionId: string,
    readonly targetId: string,
  ) {}

  static async open(cdp: Cdp) {
    const { targetId } = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
    const page = new Page(cdp, sessionId, targetId)
    await Promise.all([page.send('Page.enable'), page.send('Network.enable')])
    return page
  }

  // Takes control of a tab that already exists (e.g. a popup the page opened).
  static async attach(cdp: Cdp, targetId: string) {
    const { sessionId } = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })
    const page = new Page(cdp, sessionId, targetId)
    await page.send('Page.enable')
    return page
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) {
    return this.cdp.send<T>(method, params, this.sessionId)
  }

  on(method: string, handler: (params: Record<string, unknown>) => void) {
    return this.cdp.onEvent((event, params, sessionId) => {
      if (event === method && sessionId === this.sessionId) handler(params)
    })
  }

  // Navigates and waits for the load event (or `timeoutMs`).
  async goto(url: string, timeoutMs = 20_000) {
    let stop = () => {}
    const loaded = new Promise<void>((resolve) => {
      stop = this.on('Page.loadEventFired', () => resolve())
    })
    await this.send('Page.navigate', { url })
    await Promise.race([loaded, Bun.sleep(timeoutMs)])
    stop()
  }

  async evaluate<T>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.send<{ result: { value?: T }; exceptionDetails?: { text: string } }>(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
    )
    if (exceptionDetails) throw new Error(exceptionDetails.text)
    return result.value as T
  }

  url() {
    return this.evaluate<string>('location.href')
  }

  async cookies(domain: string) {
    const { cookies } = await this.send<{ cookies: Cookie[] }>('Network.getAllCookies')
    return cookies.filter((cookie) => cookie.domain.replace(/^\./, '').endsWith(domain))
  }

  // Runs `action` and returns the JSON bodies of the responses whose URL matches,
  // once none is pending and `settleMs` passed without new ones (or `timeoutMs`).
  // `expect`: keep waiting (up to `timeoutMs`) until at least that many have arrived, for
  // pages that request their data a while after loading.
  // `raw`: the bodies as text, unparsed (e.g. to read data a site puts in its HTML).
  async capture(
    match: (url: string) => boolean,
    action: () => Promise<void>,
    { settleMs = 2500, timeoutMs = 25_000, expect = 0, raw = false } = {},
  ) {
    const urls = new Map<string, string>()
    const pending = new Set<Promise<void>>()
    const bodies: { url: string; body: unknown }[] = []
    let lastActivity = Date.now()

    const stopResponse = this.on('Network.responseReceived', (params) => {
      const response = params.response as { url: string }
      if (match(response.url)) {
        urls.set(params.requestId as string, response.url)
        lastActivity = Date.now()
      }
    })
    const stopFinished = this.on('Network.loadingFinished', (params) => {
      const requestId = params.requestId as string
      const url = urls.get(requestId)
      if (!url) return
      const read = this.send<{ body: string; base64Encoded: boolean }>('Network.getResponseBody', { requestId })
        .then(({ body, base64Encoded }) => {
          const text = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body
          bodies.push({ url, body: raw ? text : JSON.parse(text) })
        })
        .catch(() => {})
        .finally(() => {
          pending.delete(read)
          lastActivity = Date.now()
        })
      pending.add(read)
    })

    const started = Date.now()
    try {
      await action()
      while (Date.now() - started < timeoutMs && (pending.size > 0 || Date.now() - lastActivity < settleMs || bodies.length < expect)) {
        await Bun.sleep(200)
      }
      await Promise.all(pending)
    } finally {
      stopResponse()
      stopFinished()
    }
    return bodies
  }

  close() {
    return this.cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {})
  }
}
