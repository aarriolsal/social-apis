import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readlinkSync, rmSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { Cdp } from './cdp'
import { privateDir } from './paths'

// By absolute path: the server may run with a PATH that does not include /usr/bin
// (a service, another shell), where spawning a bare 'google-chrome' fails.
const CHROME_CANDIDATES = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/opt/google/chrome/chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
]
let chromeBin: string | null = null
const findChrome = () => {
  chromeBin ??= process.env.CHROME_BIN ?? CHROME_CANDIDATES.find((path) => existsSync(path)) ?? null
  if (!chromeBin) throw new Error('Chrome is not installed: install Google Chrome or set CHROME_BIN to its path')
  return chromeBin
}

// google-chrome is a shell script that needs the usual system folders in PATH.
const chromeEnv = () => ({ ...process.env, PATH: [process.env.PATH, '/usr/local/bin', '/usr/bin', '/bin'].filter(Boolean).join(':') })

// The user agent of the installed Chrome as a normal window sends it. Headless Chrome
// says "HeadlessChrome", which X answers with 403; both modes must look the same so
// the session is not tied to a different browser.
let userAgent: string | null = null
const chromeUserAgent = () => {
  if (!userAgent) {
    // If asking fails (no output), a recent version: only the UA's major number is used.
    const output = spawnSync(findChrome(), ['--version'], { encoding: 'utf8', env: chromeEnv() }).stdout ?? ''
    const version = output.match(/(\d+)\./)?.[1] ?? '159'
    userAgent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${version}.0.0.0 Safari/537.36`
  }
  return userAgent
}

// Chrome marks a profile in use with a SingletonLock link to "<hostname>-<pid>". If
// that Chrome is gone (the server or container stopped while it ran; a new container
// has another hostname) the lock stays and Chrome refuses the profile: remove it then.
const clearStaleLock = (profileDir: string) => {
  let target: string
  try {
    target = readlinkSync(join(profileDir, 'SingletonLock'))
  } catch {
    return
  }
  const split = target.lastIndexOf('-')
  const host = target.slice(0, split)
  const pid = Number(target.slice(split + 1))
  let alive = false
  if (host === hostname() && pid > 0) {
    try {
      // Is that pid still a Chrome? (After a restart, another process may have it.)
      alive = /chrom/i.test(readFileSync(`/proc/${pid}/comm`, 'utf8'))
    } catch {
      alive = false
    }
  }
  if (!alive) for (const name of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) rmSync(join(profileDir, name), { force: true })
}

export type Chrome = { cdp: Cdp; process: ChildProcess; profileDir: string; close: () => Promise<void> }

// Starts Chrome on its own profile. `headless: false` opens a normal window on this
// computer's screen (to log in); headless runs it without one.
export const launchChrome = async ({
  profileDir,
  headless,
  url = 'about:blank',
}: {
  profileDir: string
  headless: boolean
  url?: string
}): Promise<Chrome> => {
  privateDir(profileDir)
  clearStaleLock(profileDir)
  const portFile = join(profileDir, 'DevToolsActivePort')
  rmSync(portFile, { force: true })

  const args = [
    `--user-data-dir=${profileDir}`,
    // Cookies encrypted with a key in the GNOME keyring (on disk they start with "v11"),
    // not with Chrome's fixed fallback key. Where there is no keyring (Docker) the image
    // sets CHROME_PASSWORD_STORE=basic: then the volume's permissions protect them.
    `--password-store=${process.env.CHROME_PASSWORD_STORE ?? 'gnome-libsecret'}`,
    // Extra flags for where Chrome runs (e.g. Docker: --disable-dev-shm-usage).
    ...(process.env.CHROME_FLAGS?.split(/\s+/).filter(Boolean) ?? []),
    // DevTools only on 127.0.0.1, on a free port written to DevToolsActivePort.
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-features=Translate,MediaRouter',
    `--user-agent=${chromeUserAgent()}`,
    ...(headless ? ['--headless=new', '--disable-blink-features=AutomationControlled', '--window-size=1280,1000'] : ['--new-window']),
    url,
  ]
  const child = spawn(findChrome(), args, { stdio: 'ignore', env: chromeEnv() })
  let exited = false
  child.once('exit', () => {
    exited = true
  })

  let endpoint: string | null = null
  for (let waited = 0; waited < 20_000 && !endpoint; waited += 100) {
    if (exited) throw new Error('Chrome closed on start: the account may be open in another Chrome of the app')
    if (existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, 'utf8').split('\n')
      if (port && path) endpoint = `ws://127.0.0.1:${port}${path}`
    }
    if (!endpoint) await Bun.sleep(100)
  }
  if (!endpoint) {
    child.kill()
    throw new Error('Chrome did not start')
  }

  const cdp = await Cdp.connect(endpoint)
  const close = async () => {
    // Browser.close lets Chrome write its cookies to disk before quitting.
    await Promise.race([cdp.send('Browser.close').catch(() => {}), Bun.sleep(3000)])
    await Promise.race([new Promise((resolve) => child.once('exit', resolve)), Bun.sleep(5000)])
    if (!exited) child.kill('SIGKILL')
    cdp.close()
  }
  return { cdp, process: child, profileDir, close }
}

// Whether the login can open a real window on this computer's screen. Without one
// (Docker, a server) the login page is shown inside the web app instead (remote.ts).
export const canOpenWindow = () => process.env.ACCOUNTS_LOGIN !== 'remote' && Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY)
