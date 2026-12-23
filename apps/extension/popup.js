// Sends the session of this browser (its cookies for a network) to the user's Social APIs
// app, which keeps it in that account's Chrome profile. The cookies only go to the app the
// user typed in; nothing is kept here but its address.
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
  await ext.storage.local.set({ app })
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

const row = (app, account, elsewhere, session, reload) => {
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
  note.textContent = elsewhere
    ? 'Se conecta en otra instancia de la app'
    : session.complete
      ? status.text
      : `Sin sesión de ${account.domain} aquí`
  note.className = elsewhere || !session.complete ? '' : status.tone
  name.append(title, note)

  const send = document.createElement('button')
  send.type = 'button'
  send.className = 'send'
  send.textContent = account.status === 'ok' ? 'Reenviar' : 'Enviar'
  send.disabled = elsewhere || !session.complete
  send.title = send.disabled ? '' : `Enviar tu sesión de ${account.name} a la app`
  send.addEventListener('click', async () => {
    send.disabled = true
    send.textContent = 'Comprobando…'
    show('error', false)
    try {
      // The same shape as a cookie extension's export, which the app already reads.
      const { cookies } = await sessionOf(account)
      const response = await fetch(`${app}/api/accounts/${account.network}/session`, {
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

const start = async () => {
  const { app } = await ext.storage.local.get('app')
  if (!app) return setup()
  if (!(await ext.permissions.contains(permissionsFor(app)))) return setup(app, 'Falta el permiso: pulsa Guardar para darlo.')

  show('setup', false)
  show('main', true)
  show('edit', true)
  $('where').textContent = app
  const list = $('networks')

  const reload = async () => {
    try {
      const response = await fetch(`${app}/api/accounts`)
      if (!response.ok) throw new Error(await errorText(response))
      const { accounts, elsewhere = [] } = await response.json()
      const rows = await Promise.all(
        accounts.map(async (account) => row(app, account, elsewhere.includes(account.network), await sessionOf(account), reload)),
      )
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
