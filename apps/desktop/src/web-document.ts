/** Local Web document and authenticated HTTP forwarding for the application window. */
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon',
}
const BASE_POLICY = "default-src 'self'; object-src 'none'; base-uri 'none'"
const CONTENT_POLICY = 'Content-Security-Policy'

function applicationPolicy(nonce: string, host?: string): string {
  const socket = host === undefined ? '' : ` ${new URL(host).origin.replace(/^http/u, 'ws')}`
  // Cordis constructs its expression evaluator at import time (vendor/loader/src/config/utils.ts:5).
  return [BASE_POLICY, `script-src 'self' 'nonce-${nonce}' 'unsafe-eval'`, "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", `connect-src 'self'${socket}`, "worker-src 'self' blob:", "frame-src 'self' blob: dsh-app://shell", "frame-ancestors 'none'"].join('; ')
}

/**
 * @param request - Application index request before Host readiness.
 * @returns Empty document that keeps the isolated update preload active while the Host starts.
 */
export function desktopStartupDocument(request: Request): Response {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  return new Response(request.method === 'HEAD' ? null : '<!doctype html><meta charset="utf-8">', { headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
    [CONTENT_POLICY]: "default-src 'none'; style-src 'unsafe-inline'; frame-src blob: dsh-app://shell; frame-ancestors 'none'; base-uri 'none'",
  } })
}

/**
 * Read an application-owned static asset; the index waits for asynchronous Host injections.
 * @param request - Local application request.
 * @param root - Packaged Web dist directory.
 * @param host - Desktop-owned Host URL whose WebSocket the application may connect to.
 * @returns Static response, or a missing/invalid path response.
 */
export async function serveWebDocument(request: Request, root: string, host?: string): Promise<Response> {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  const url = new URL(request.url)
  let pathname: string
  try { pathname = decodeURIComponent(url.pathname) } catch { return new Response(null, { status: 400 }) }
  const target = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname))
  const directory = resolve(root)
  if (!target.startsWith(directory + sep)) return new Response(null, { status: 403 })
  let body: Buffer
  try { body = await readFile(target) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 })
    throw error
  }
  const headers = new Headers({ 'content-type': MIME[extname(target)] ?? 'application/octet-stream' })
  let content: string | Uint8Array<ArrayBuffer> = new Uint8Array(body)
  if (url.hostname === 'app' && (pathname === '/' || pathname === '/index.html')) {
    const nonce = randomBytes(24).toString('base64')
    headers.set(CONTENT_POLICY, applicationPolicy(nonce, host))
    headers.set('cache-control', 'no-store')
    content = body.toString().replace('<head>', `<head><script id="dsh-desktop-boot" nonce="${nonce}">globalThis.__DSH_BOOT_READY__ = Promise.withResolvers()</script>`)
  } else if (url.hostname === 'shell' && extname(target) === '.html') {
    // Windows embeds the mandatory dialog in the application; other shell pages are never framed.
    const ancestors = pathname === '/mandatory-update.html' ? 'dsh-app://app' : "'none'"
    headers.set(CONTENT_POLICY, `${BASE_POLICY}; connect-src 'none'; frame-ancestors ${ancestors}`)
  }
  return new Response(request.method === 'HEAD' ? null : content, { headers })
}

/** Cookie store operations used to remove legacy Host authentication cookies. */
export interface HostCookieStore {
  get(filter: { url: string }): Promise<readonly { readonly name: string }[]>
  remove(url: string, name: string): Promise<void>
}

/**
 * Remove every `dsh-auth-*` cookie that earlier releases left in a cookie store for the Host's hostname.
 * Cookies ignore ports, so cookies from earlier random-port Hosts would otherwise travel with every
 * request to that hostname until they expire.
 * @param cookies - Electron session cookie store.
 * @param url - Host URL; cookies for its hostname on every port are removed.
 */
export async function removeLegacyHostCookies(cookies: HostCookieStore, url: string): Promise<void> {
  const origin = new URL(url).origin
  for (const { name } of await cookies.get({ url: origin })) {
    if (name.startsWith('dsh-auth-')) await cookies.remove(origin, name)
  }
}

/**
 * Response headers not relayed to the renderer. `set-cookie` would hand the
 * Host's authentication cookie to the page's cookie jar, which the shell owns
 * instead; the rest describe the Node `fetch` connection (its encoding, length,
 * and hop-by-hop transport), which Chromium never sees.
 */
const WITHHELD_RESPONSE_HEADERS = [
  'set-cookie',
  'content-encoding', 'content-length',
  'transfer-encoding', 'connection', 'keep-alive', 'te', 'trailer', 'upgrade', 'proxy-authenticate', 'proxy-authorization',
]

/** Host routes whose responses carry immutable cache headers keyed by a per-process revision. */
const PLUGIN_BUNDLE_PATH = /^\/plugins\//u

/**
 * Forward local application requests to its authenticated Host, preserving streaming and cancellation.
 * Plugin bundle responses lose their `cache-control` for `no-store`: the Host marks them immutable
 * under a revision that changes every launch, so Chromium's disk cache would only accumulate bundles
 * no later launch can reuse.
 * @param request - Request from the application origin.
 * @param host - Owned Host URL.
 * @param cookie - Desktop-private credential carried in the Cookie header for the owned Host.
 * @param binding - Main-process proof bound to the requesting renderer webContents.
 * @returns Host response without connection-level headers.
 */
export async function forwardWebRequest(request: Request, host: string, cookie: string, binding?: string): Promise<Response> {
  const source = new URL(request.url)
  const origin = request.headers.get('origin')
  if (origin !== null && origin !== 'dsh-app://app') return new Response(null, { status: 403 })
  if (binding === undefined || binding === '') return new Response(null, { status: 403 })
  const target = new URL(host)
  target.pathname = source.pathname
  target.search = source.search
  const headers = new Headers(request.headers)
  for (const name of ['host', 'origin', 'cookie', 'sec-fetch-site', 'x-dsh-desktop-binding', 'x-dsh-desktop-internal']) headers.delete(name)
  headers.set('cookie', cookie)
  headers.set('x-dsh-desktop-binding', binding)
  const init = { method: request.method, headers, body: request.body, signal: request.signal, duplex: 'half', redirect: 'manual' as const }
  const response = await fetch(target, init)
  const outgoing = new Headers(response.headers)
  for (const name of WITHHELD_RESPONSE_HEADERS) outgoing.delete(name)
  if (PLUGIN_BUNDLE_PATH.test(source.pathname)) outgoing.set('cache-control', 'no-store')
  return new Response(response.body, { status: response.status, headers: outgoing })
}
