// The login page shown inside the web app, for when the server has no screen to open a
// window on (Docker). The login runs in a headless Chrome; its tab is streamed as JPEG
// frames (CDP screencast) and the user's clicks and keys are replayed in it.
//
// What the user types goes through the server to that Chrome and nowhere else: it is not
// logged or stored. It travels like any request to the app, so outside the home network
// use Tailscale or HTTPS.

import { Page, type Cdp } from './cdp'
import type { LoginHost } from './networks'

export const VIEWPORT = { width: 1100, height: 820 }

type Frame = { data: string; width: number; height: number; popup: boolean }

export type RemoteOptions = { loginUrl: string; loginHosts: LoginHost[] }

export const allowedUrl = (url: string, hosts: LoginHost[]) => {
  try {
    const { protocol, hostname, pathname } = new URL(url)
    if (protocol === 'about:' || protocol === 'blob:' || protocol === 'data:') return true
    if (protocol !== 'https:') return false
    return hosts.some((entry) => {
      const host = typeof entry === 'string' ? entry : entry.host
      const onHost = hostname === host || hostname.endsWith(`.${host}`)
      return onHost && (typeof entry === 'string' || entry.paths.test(pathname))
    })
  } catch {
    return false
  }
}

// Popups the login opens (e.g. "Continue with Google") are followed: while one is open it
// is what is shown and receives the input; when it closes, the page behind it is back.
export class RemoteView {
  private latest: Frame | null = null
  private version = 0
  private readonly waiters = new Set<() => void>()
  private ended = false
  private stopFrames = () => {}
  private stopTargets = () => {}
  private readonly stack: Page[] = []

  private constructor(
    private readonly cdp: Cdp,
    private readonly options: RemoteOptions,
  ) {}

  static async start(cdp: Cdp, page: Page, options: RemoteOptions) {
    const view = new RemoteView(cdp, options)
    view.stack.push(page)
    await view.show(page)
    view.stopTargets = cdp.onEvent((method, params) => {
      const info = params.targetInfo as { targetId: string; type: string; url?: string; openerId?: string } | undefined
      if (method === 'Target.targetCreated' && info?.type === 'page' && view.stack.some((open) => open.targetId === info.openerId)) {
        void view.openPopup(info.targetId).catch(() => {})
      }
      if (method === 'Target.targetDestroyed') void view.closePopup(params.targetId as string).catch(() => {})
      // A popup that loaded a page outside the login before it was guarded (links that
      // open in a new tab, like "Terms"): close it.
      if (method === 'Target.targetInfoChanged' && info && !allowedUrl(info.url ?? '', options.loginHosts)) {
        const popup = view.stack.slice(1).find((open) => open.targetId === info.targetId)
        if (popup) void view.closeTarget(popup)
      }
    })
    await cdp.send('Target.setDiscoverTargets', { discover: true })
    return view
  }

  // The tab on top: the one shown and driven.
  get page() {
    return this.stack[this.stack.length - 1]
  }

  private async show(page: Page) {
    this.stopFrames()
    this.stopFrames = page.on('Page.screencastFrame', (params) => {
      void page.send('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {})
      const metadata = params.metadata as { deviceWidth: number; deviceHeight: number }
      this.latest = {
        data: params.data as string,
        width: Math.round(metadata.deviceWidth),
        height: Math.round(metadata.deviceHeight),
        popup: this.stack.length > 1,
      }
      this.version++
      this.wake()
    })
    await page.send('Emulation.setDeviceMetricsOverride', { ...VIEWPORT, deviceScaleFactor: 1, mobile: false })
    await declinePasskeys(page)
    await this.guardNavigation(page)
    // Restarting it also sends a first frame, so the switch shows at once.
    await page.send('Page.stopScreencast').catch(() => {})
    await page.send('Page.startScreencast', { format: 'jpeg', quality: 70, everyNthFrame: 1 })
  }

  // Main-frame navigations outside the login's sites are answered with "204 No Content",
  // which leaves the page as it was (no error page). Frames inside (captchas) are free.
  private readonly guarded = new WeakSet<Page>()
  private async guardNavigation(page: Page) {
    if (this.guarded.has(page)) return
    this.guarded.add(page)
    const { frameTree } = await page.send<{ frameTree: { frame: { id: string } } }>('Page.getFrameTree')
    page.on('Fetch.requestPaused', (params) => {
      const request = params.request as { url: string }
      const blocked = params.frameId === frameTree.frame.id && !allowedUrl(request.url, this.options.loginHosts)
      void page
        .send(
          blocked ? 'Fetch.fulfillRequest' : 'Fetch.continueRequest',
          blocked ? { requestId: params.requestId, responseCode: 204 } : { requestId: params.requestId },
        )
        .catch(() => {})
    })
    await page.send('Fetch.enable', { patterns: [{ resourceType: 'Document', requestStage: 'Request' }] })
  }

  closeTarget(page: Page) {
    return this.cdp.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {})
  }

  // The buttons above the screen: back, close the popup, start the login again.
  async navigate(action: 'back' | 'close' | 'home') {
    const page = this.page
    const isPopup = this.stack.length > 1
    if (action === 'close') {
      if (isPopup) await this.closeTarget(page)
      return
    }
    if (action === 'home') {
      for (const popup of this.stack.slice(1)) await this.closeTarget(popup)
      await this.stack[0].send('Page.navigate', { url: this.options.loginUrl })
      return
    }
    const { currentIndex, entries } = await page.send<{ currentIndex: number; entries: { id: number; url: string }[] }>(
      'Page.getNavigationHistory',
    )
    const previous = entries[currentIndex - 1]
    if (previous && previous.url !== 'about:blank') await page.send('Page.navigateToHistoryEntry', { entryId: previous.id })
    else if (isPopup) await this.closeTarget(page)
  }

  private async openPopup(targetId: string) {
    if (this.ended) return
    const popup = await Page.attach(this.cdp, targetId)
    await this.page.send('Page.stopScreencast').catch(() => {})
    this.stack.push(popup)
    await this.show(popup)
  }

  private async closePopup(targetId: string) {
    const index = this.stack.findIndex((open) => open.targetId === targetId)
    if (index <= 0) return
    const wasOnTop = index === this.stack.length - 1
    this.stack.splice(index, 1)
    if (wasOnTop && !this.ended) await this.show(this.page)
  }

  private wake() {
    for (const waiter of this.waiters) waiter()
    this.waiters.clear()
  }

  end() {
    if (this.ended) return
    this.ended = true
    this.stopFrames()
    this.stopTargets()
    void this.page.send('Page.stopScreencast').catch(() => {})
    this.wake()
  }

  // A Server-Sent Events stream of frames. It sends the newest frame each time the
  // client is ready for one (frames in between are skipped on a slow network), and
  // "end" when the login finishes.
  stream() {
    const encoder = new TextEncoder()
    let sent = -1
    let closed = false
    const next = () =>
      new Promise<void>((resolve) => {
        if (this.ended || closed || this.version !== sent) return resolve()
        const timer = setTimeout(done, 8_000) // under Bun's 10 s idle timeout
        function done() {
          clearTimeout(timer)
          resolve()
        }
        this.waiters.add(done)
      })

    return new ReadableStream<Uint8Array>({
      pull: async (controller) => {
        await next()
        if (closed) return
        if (this.ended) {
          controller.enqueue(encoder.encode('event: end\ndata: {}\n\n'))
          closed = true
          controller.close()
          return
        }
        if (this.latest && this.version !== sent) {
          sent = this.version
          controller.enqueue(encoder.encode(`event: frame\ndata: ${JSON.stringify(this.latest)}\n\n`))
        } else {
          controller.enqueue(encoder.encode(': keep-alive\n\n'))
        }
      },
      cancel: () => {
        closed = true
      },
    })
  }

  // Replays one input event from the user (already validated by parseInput).
  async input(event: RemoteInput) {
    if (event.type === 'nav') return this.navigate(event.action)
    const send = (method: string, params: Record<string, unknown>) => this.page.send(method, params)
    switch (event.type) {
      case 'mouse':
        return send('Input.dispatchMouseEvent', {
          type: { down: 'mousePressed', up: 'mouseReleased', move: 'mouseMoved' }[event.action],
          x: event.x,
          y: event.y,
          button: event.action === 'move' && !event.pressed ? 'none' : 'left',
          buttons: event.pressed || event.action === 'down' ? 1 : 0,
          clickCount: event.action === 'move' ? 0 : 1,
        })
      case 'wheel':
        return send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: event.x, y: event.y, deltaX: event.dx, deltaY: event.dy })
      case 'text':
        return send('Input.insertText', { text: event.text })
      case 'key': {
        const key = KEYS[event.key]
        const modifiers = event.ctrl ? 2 : 0
        const commands = event.ctrl && event.key === 'a' ? ['selectAll'] : undefined
        await send('Input.dispatchKeyEvent', { type: key.text ? 'keyDown' : 'rawKeyDown', ...key, modifiers, commands })
        return send('Input.dispatchKeyEvent', { type: 'keyUp', ...key, modifiers })
      }
    }
  }
}

// A passkey request ("Use your passkey") opens a dialog of the browser itself, which a
// headless Chrome has not: the request would hang and block the page. An empty virtual
// authenticator makes it fail at once, as if the user cancelled the dialog, so the site
// offers its other ways to verify (which the user completes).
const passkeysDeclined = new WeakSet<Page>()
const declinePasskeys = async (page: Page) => {
  if (passkeysDeclined.has(page)) return
  passkeysDeclined.add(page)
  await page.send('WebAuthn.enable', { enableUI: false })
  await page.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
}

const KEYS: Record<string, { key: string; code: string; windowsVirtualKeyCode: number; text?: string }> = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
  Home: { key: 'Home', code: 'Home', windowsVirtualKeyCode: 36 },
  End: { key: 'End', code: 'End', windowsVirtualKeyCode: 35 },
  a: { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 },
}

export type RemoteInput =
  | { type: 'mouse'; action: 'down' | 'up' | 'move'; x: number; y: number; pressed: boolean }
  | { type: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { type: 'text'; text: string }
  | { type: 'key'; key: string; ctrl: boolean }
  | { type: 'nav'; action: 'back' | 'close' | 'home' }

const inside = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
const delta = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(-2000, Math.min(2000, value)) : 0)

// Checks an input event sent by the web; null if it is not a valid one.
export const parseInput = (body: unknown): RemoteInput | null => {
  const event = body as Record<string, unknown> | null
  if (!event || typeof event !== 'object') return null
  const point = inside(event.x, VIEWPORT.width) && inside(event.y, VIEWPORT.height)
  switch (event.type) {
    case 'mouse':
      return point && (event.action === 'down' || event.action === 'up' || event.action === 'move')
        ? { type: 'mouse', action: event.action, x: event.x as number, y: event.y as number, pressed: event.pressed === true }
        : null
    case 'wheel':
      return point ? { type: 'wheel', x: event.x as number, y: event.y as number, dx: delta(event.dx), dy: delta(event.dy) } : null
    case 'text':
      return typeof event.text === 'string' && event.text.length > 0 && event.text.length <= 2000
        ? { type: 'text', text: event.text }
        : null
    case 'key':
      return typeof event.key === 'string' && Object.hasOwn(KEYS, event.key) && (event.key !== 'a' || event.ctrl === true)
        ? { type: 'key', key: event.key, ctrl: event.ctrl === true }
        : null
    case 'nav':
      return event.action === 'back' || event.action === 'close' || event.action === 'home' ? { type: 'nav', action: event.action } : null
    default:
      return null
  }
}
