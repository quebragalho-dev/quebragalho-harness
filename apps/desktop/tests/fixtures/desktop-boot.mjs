/** Observe the built Desktop's real Chromium HTTP and WebSocket startup with a disposable Host. */
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const [application, userData] = process.argv.slice(2)
app.setAppPath(application)
app.setPath('userData', userData)

async function observeBoot(window) {
  const inspector = window.webContents.debugger
  const bundle = Promise.withResolvers()
  const socket = Promise.withResolvers()
  const sockets = new Set()
  inspector.attach('1.3')
  function observe(_event, method, fields) {
    if (method === 'Network.responseReceived') {
      const { url, status } = fields.response
      if (url.startsWith('dsh-app://app/plugins/??@deepseek-ai/dsh-client-modules/client.js&')) bundle.resolve({ url, status })
    } else if (method === 'Network.webSocketCreated' && new URL(fields.url).pathname === '/api/remote.mux') {
      sockets.add(fields.requestId)
    } else if (method === 'Network.webSocketHandshakeResponseReceived' && sockets.has(fields.requestId)) {
      socket.resolve(fields.response.status)
    }
  }
  inspector.on('message', observe)
  try {
    await inspector.sendCommand('Network.enable')
    const { url, status } = await bundle.promise
    if (status !== 200) throw new Error(`Initial plugin bundle returned HTTP ${status}`)
    const handshake = await socket.promise
    if (handshake !== 101) throw new Error(`Desktop WebSocket returned HTTP ${handshake}`)
    const other = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
    try {
      // The public app document is accessible; its protected Host bundle is not.
      await other.loadURL('dsh-app://app/')
      const denied = await other.loadURL(url).then(() => 'loaded', error => error.code)
      return { bundle: status, socket: handshake, unownedBundle: denied }
    } finally {
      other.destroy()
    }
  } finally {
    inspector.off('message', observe)
    if (inspector.isAttached()) inspector.detach()
  }
}

const timer = setTimeout(() => {
  console.error('Timed out observing Desktop bootstrap')
  app.exit(1)
}, 25_000)
app.once('browser-window-created', (_event, window) => {
  void observeBoot(window).then((result) => {
    clearTimeout(timer)
    console.log(`DESKTOP_BOOT_RESULT ${JSON.stringify(result)}`)
    app.exit(0)
  }).catch((error) => {
    clearTimeout(timer)
    console.error(error)
    app.exit(1)
  })
})
await import(pathToFileURL(join(application, 'lib/main.js')).href)
