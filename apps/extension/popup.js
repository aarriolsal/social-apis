// Sends the session of this browser (its cookies for a network) to the user's Social APIs
// app, which keeps it in a file of its server. The cookies only go to the app the user typed
// in. Kept here: its address and, if paired with a code, the token that only lets it send
// sessions for that user (revoked from the app's profile).
'use strict'

const ext = globalThis.browser ?? globalThis.chrome
const NETWORK_ORIGINS = ext.runtime.getManifest().host_permissions

const $ = (id) => document.getElementById(id)
const show = (id, visible) => {
  $(id).hidden = !visible
}

const originOf = (text) => {
  try {
    const url = new URL(text.trim())
    return /^https?:$/.test(url.protocol) ? url.origin : null
  } catch {
    return null
  }
}

// With the app's own session in this browser (its cookie) or, if paired, the extension's token.
const request = async (url, init = {}) => {
  const { token } = await ext.storage.local.get('token')
  return fetch(url, {
    ...init,
    credentials: 'include',
    headers: { ...(init.headers ?? {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
  })
}

const permissionsFor = (app) => ({ origins: [`${app}/*`, ...NETWORK_ORIGINS] })

const errorText = async (response) => {
  const body = await response.json().catch(() => null)
  if (body?.missing) return `Faltan cookies: ${body.missing.join(', ')}`
  if (body?.rejected) return 'La red no ha aceptado la sesión.'
  return body?.message ?? body?.error ?? `Error ${response.status}`
}

// ---- Setup: the app's address, and the permission to reach it ----

const setup = (app, message) => {
  show('main', false)
  show('pair', false)
  show('edit', false)
  show('setup', true)
  $('app').value = app ?? ''
  $('setup-error').textContent = message ?? ''
  show('setup-error', Boolean(message))
  $('app').focus()
}

$('setup').addEventListener('submit', async (event) => {
  event.preventDefault()
  const app = originOf($('app').value)
  if (!app) return setup($('app').value, 'Escribe la dirección completa, con http:// o https://')
  // Asked before any await, or the browser no longer sees it as the user's click. Firefox
  // may close the popup while asking: the address is saved meanwhile, so reopening is enough.
  const asking = ext.permissions.request(permissionsFor(app)).catch(() => false)
  // Another app: the token of the previous one is no good there.
  await ext.storage.local.set({ app })
  await ext.storage.local.remove('token')
  const granted = await asking
  if (!granted) return setup(app, 'Sin el permiso no puede leer la sesión ni enviarla a tu app.')
  void start()
})

$('edit').addEventListener('click', async () => {
  const { app } = await ext.storage.local.get('app')
  setup(app)
})

// ---- The networks ----

const sessionOf = async (account) => {
  const cookies = await ext.cookies.getAll({ domain: account.domain })
  const names = new Set(cookies.filter((cookie) => cookie.value).map((cookie) => cookie.name))
  return { cookies, complete: account.session_cookies.every((name) => names.has(name)) }
}

const statusText = (account) =>
  account.status === 'ok'
    ? { text: `Conectada${account.username ? ` · @${account.username}` : ''}`, tone: 'ok' }
    : account.status === 'expired'
      ? { text: 'Sesión caducada en la app', tone: 'bad' }
      : { text: 'Sin conectar en la app', tone: '' }

const row = (app, account, session, reload) => {
  const item = document.createElement('li')
  const logo = document.createElement('img')
  logo.src = `${app}/networks/${account.network}.png`
  logo.alt = ''
  const name = document.createElement('span')
  name.className = 'name'
  const title = document.createElement('strong')
  title.textContent = account.name
  const note = document.createElement('small')
  const status = statusText(account)
  note.textContent = session.complete ? status.text : `Sin sesión de ${account.domain} aquí`
  note.className = session.complete ? status.tone : ''
  name.append(title, note)

  const send = document.createElement('button')
  send.type = 'button'
  send.className = 'send'
  send.textContent = account.status === 'ok' ? 'Reenviar' : 'Enviar'
  send.disabled = !session.complete
  send.title = send.disabled ? '' : `Enviar tu sesión de ${account.name} a la app`
  send.addEventListener('click', async () => {
    send.disabled = true
    send.textContent = 'Comprobando…'
    show('error', false)
    try {
      // The same shape as a cookie extension's export, which the app already reads.
      const { cookies } = await sessionOf(account)
      const response = await request(`${app}/api/accounts/${account.network}/session`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cookies: JSON.stringify(cookies) }),
      })
      if (!response.ok) throw new Error(await errorText(response))
    } catch (error) {
      $('error').textContent = `${account.name}: ${error.message}`
      show('error', true)
    }
    void reload()
  })

  item.append(logo, name, send)
  return item
}

// The app's pages get content.js, which tells them the extension is installed. Registered
// for the address saved (and moved with it when it changes); the browser keeps it.
const ANNOUNCE = 'announce'
const announce = async (app) => {
  if (!ext.scripting?.registerContentScripts) return
  const script = { id: ANNOUNCE, js: ['content.js'], matches: [`${app}/*`], runAt: 'document_start' }
  try {
    const registered = await ext.scripting.getRegisteredContentScripts({ ids: [ANNOUNCE] })
    if (registered.length) await ext.scripting.updateContentScripts([script])
    else await ext.scripting.registerContentScripts([script])
  } catch {
    // Only the notice in the app is lost: sending sessions works without it.
  }
}

// ---- Pairing: a code from the app's profile, traded once for the extension's token ----

const pair = (app, message) => {
  show('main', false)
  show('pair', true)
  $('pair-error').textContent = message ?? ''
  show('pair-error', Boolean(message))
  $('code').focus()
  $('pair').onsubmit = async (event) => {
    event.preventDefault()
    const response = await fetch(`${app}/api/auth/pair/use`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: $('code').value.trim() }),
    }).catch(() => null)
    if (!response) return pair(app, `No se pudo conectar con ${app}`)
    const body = await response.json().catch(() => null)
    if (!response.ok)
      return pair(
        app,
        body?.error === 'too_many_attempts'
          ? `Demasiados intentos: espera ${body.retry_after ?? 60} s.`
          : 'Código incorrecto o caducado: pide otro en la app.',
      )
    await ext.storage.local.set({ token: body.token })
    $('code').value = ''
    show('pair', false)
    void start()
  }
}

const start = async () => {
  const { app } = await ext.storage.local.get('app')
  if (!app) return setup()
  if (!(await ext.permissions.contains(permissionsFor(app)))) return setup(app, 'Falta el permiso: pulsa Guardar para darlo.')
  void announce(app)

  show('setup', false)
  show('pair', false)
  show('main', true)
  show('edit', true)
  $('where').textContent = app
  const list = $('networks')

  const reload = async () => {
    try {
      const response = await request(`${app}/api/accounts`)
      if (response.status === 401) {
        // A token revoked from the app is forgotten.
        await ext.storage.local.remove('token')
        return pair(app)
      }
      if (!response.ok) throw new Error(await errorText(response))
      const { accounts } = await response.json()
      const rows = await Promise.all(accounts.map(async (account) => row(app, account, await sessionOf(account), reload)))
      list.replaceChildren(...rows)
    } catch (error) {
      list.replaceChildren()
      $('error').textContent = `No se pudo conectar con ${app}: ${error.message}`
      show('error', true)
    }
  }
  await reload()
}

void start()
