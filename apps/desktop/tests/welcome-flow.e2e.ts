/** Built Desktop profile through the real Loader, Host IPC, and a local HTTPS issuer. */
import { once } from 'node:events'
import { createServer } from 'node:https'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generate } from 'selfsigned'
import { afterEach, expect, it, vi } from 'vitest'
import type { DesktopDeviceState } from '@deepseek-ai/dsh-desktop-host/types'
import { DesktopHostProcess } from '../src/host-process.ts'
import { connectDesktopWelcome } from '../src/welcome-backend.ts'
import { builtHost, prepareDesktopHome } from './harness.ts'

const secret = 'qg-sk-synthetic-desktop-composition'
const privateCode = 'fixture-device-code-private'
afterEach(() => { vi.unstubAllEnvs() })

it.skipIf(!existsSync(builtHost))('uses the verified Desktop credential through owner RPC and cancels device login on sign-out', async () => {
  const root = mkdtempSync(join(tmpdir(), 'qg-welcome-'))
  let host: DesktopHostProcess | undefined
  let origin = ''
  let approval: 'pending' | 'bad-storage' | 'approved' = 'pending'
  const tls = generate([{ name: 'commonName', value: 'localhost' }], {
    keySize: 2048, extensions: [{ name: 'subjectAltName', altNames: [{ type: 7, ip: '127.0.0.1' }] }],
  })
  const forms: URLSearchParams[] = []
  const server = createServer({ cert: tls.cert, key: tls.private }, (request, response) => {
    let body = ''
    request.setEncoding('utf8').on('data', (chunk: string) => { body += chunk })
    request.on('end', () => {
      if (request.url === '/v1/balance') {
        const accepted = request.headers.authorization === `Bearer ${secret}`
        response.writeHead(accepted ? 200 : 401).end(JSON.stringify({ currency: 'BRL', available: '1.0000001', default: '1.0000001', bonus: '0' }))
        return
      }
      forms.push(new URLSearchParams(body))
      response.setHeader('content-type', 'application/json')
      if (request.url === '/code') response.end(JSON.stringify({ device_code: privateCode, user_code: 'TEST-42',
        verification_uri: `${origin}/connect`, verification_uri_complete: `${origin}/connect?code=TEST-42`, interval: 1, expires_in: 40 }))
      else if (request.url === '/token' && approval !== 'pending') response.end(JSON.stringify({
        access_token: approval === 'bad-storage' ? 'qg-sk-fixture-storage-rejection' : secret,
      }))
      else response.writeHead(400).end(JSON.stringify({ error: 'authorization_pending' }))
    })
  }).listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('missing local issuer')
    origin = `https://127.0.0.1:${String(address.port)}`
    const { home, project, paths } = await prepareDesktopHome(root)
    const nodeBin = join(root, 'runtime/primary-runtime/dependencies/node/bin')
    mkdirSync(nodeBin, { recursive: true })
    cpSync(process.execPath, join(nodeBin, process.platform === 'win32' ? 'node.exe' : 'node'))
    const ca = join(root, 'ca.pem')
    writeFileSync(ca, tls.cert)
    const preload = join(root, 'fake-vault.mjs')
    writeFileSync(preload, `import { registerHooks } from 'node:module';
      const localFetch = globalThis.fetch;
      globalThis.fetch = (input, options) => {
        const url = new URL(input instanceof Request ? input.url : input);
        if (url.hostname !== '127.0.0.1') return Promise.reject(new Error('External network is disabled in this fixture'));
        return localFetch(input, options);
      };
      registerHooks({ resolve(specifier, context, next) {
        if (specifier !== '@napi-rs/keyring') return next(specifier, context);
        return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(\`
          let value; export class AsyncEntry {
            async getPassword() { return value ?? null }
            async setPassword(next) {
              if (next === 'qg-sk-fixture-storage-rejection') throw new Error(next)
              value = next
            }
            async deleteCredential() { value = undefined; return true }
          }\`) };
      } });
      process.env.DBUS_SESSION_BUS_ADDRESS = 'autolaunch:';
    `)
    writeFileSync(join(paths.profile, 'cordis.patch.yml'), `- id: desktop-qg-device-login
  config:
    clientId: fixture-client
    trustedOrigin: ${origin}
    deviceCodeUrl: ${origin}/code
    deviceTokenUrl: ${origin}/token
- id: desktop-qg-account
  config:
    baseUrl: ${origin}/v1
    requestTimeoutMs: 5000
    maxCooldownMs: 10000
- id: webserver
  config:
    host: 127.0.0.1
    port: 0
`)
    const updates: DesktopDeviceState[] = []
    host = new DesktopHostProcess(process.execPath, project, paths.profile, {
      primaryRuntime: join(root, 'runtime', 'primary-runtime'),
      environment: { ...process.env, NODE_OPTIONS: '--import=' + JSON.stringify(preload), NODE_EXTRA_CA_CERTS: ca },
      onDeviceLogin: (state) => { updates.push(state) },
    })
    const { url, authenticationCookie } = await host.start()
    const binding = host.bindingProof(17)
    const account = async (method: string, cookie?: string, proof?: string): Promise<globalThis.Response> => {
      const endpoint = `qgAccount/${method}`
      return fetch(new URL(`/api/${endpoint}`, url), { method: 'POST',
        headers: { 'content-type': 'application/json', ...(cookie === undefined ? {} : { cookie }), ...(proof === undefined ? {} : { 'x-dsh-desktop-binding': proof }) },
        body: JSON.stringify({ type: 'client-request', rpcId: method, method: endpoint, payload: { args: {} } }),
      })
    }
    expect((await account('signOut')).status).toBe(401)
    expect((await account('state', authenticationCookie)).status).toBe(401)
    expect(await (await account('state', authenticationCookie, binding)).json()).toMatchObject({
      result: { ok: true, value: { status: 'signed-out' } },
    })
    expect(await connectDesktopWelcome(url, authenticationCookie, binding).read()).toMatchObject({ localePreference: null })
    expect(await host.deviceLogin('status')).toMatchObject({ phase: 'idle', configured: false })
    await host.deviceLogin('start')
    await expect(host.deviceLogin('start')).rejects.toThrow('already running')
    await vi.waitFor(() => { expect(updates.at(-1)).toMatchObject({ phase: 'waiting', challenge: { userCode: 'TEST-42' } }) })
    await host.deviceLogin('cancel')
    expect(updates.at(-1)).toMatchObject({ phase: 'cancelled', mayHaveIssued: true })
    expect(forms).toHaveLength(1)
    expect(await host.deviceLogin('status')).toMatchObject({ phase: 'idle', configured: false })
    approval = 'bad-storage'
    await host.deviceLogin('start')
    await vi.waitFor(() => { expect(updates.at(-1)).toMatchObject({ phase: 'error', mayHaveIssued: true }) }, { timeout: 5000 })
    expect(await host.deviceLogin('status')).toMatchObject({ phase: 'idle', configured: false })
    expect(JSON.stringify(updates)).not.toContain('qg-sk-fixture-storage-rejection')
    approval = 'approved'
    await host.deviceLogin('start')
    await vi.waitFor(() => { expect(updates.at(-1)).toMatchObject({ phase: 'approved', fileStorage: false }) }, { timeout: 5000 })
    expect(forms.map(form => form.get('client_id'))).toEqual(Array<string>(5).fill('fixture-client'))
    expect(await host.deviceLogin('status')).toMatchObject({ phase: 'idle', configured: true, fileStorage: false })
    expect(JSON.stringify(updates)).not.toContain(secret)
    expect(JSON.stringify(updates)).not.toContain(privateCode)
    const balance: unknown = await (await account('balance', authenticationCookie, binding)).json()
    expect(balance).toMatchObject({
      result: { ok: true, value: { status: 'ready', value: { currency: 'BRL', available: '1.0000001' } } },
    })
    expect(JSON.stringify(balance)).not.toContain(secret)
    expect(await (await account('signOut', authenticationCookie, binding)).json()).toMatchObject({
      result: { ok: true, value: { status: 'signed-out', notice: 'key-still-valid' } },
    })
    expect(await host.deviceLogin('status')).toMatchObject({ phase: 'idle', configured: false })
    approval = 'pending'
    await host.deviceLogin('start')
    await vi.waitFor(() => { expect(updates.at(-1)).toMatchObject({ phase: 'waiting', challenge: { userCode: 'TEST-42' } }) })
    expect(await (await account('signOut', authenticationCookie, binding)).json()).toMatchObject({
      result: { ok: true, value: { status: 'signed-out' } },
    })
    await vi.waitFor(() => { expect(updates.at(-1)).toMatchObject({ phase: 'cancelled', mayHaveIssued: true }) })
    const credentialsFile = join(home, '.credentials.yaml')
    if (existsSync(credentialsFile)) expect(readFileSync(credentialsFile, 'utf8')).not.toContain(secret)
    await host.stop(true)
  } finally {
    await host?.stop()
    await new Promise<void>((resolve) => { server.close(() => { resolve() }); server.closeAllConnections() })
    rmSync(root, { recursive: true, force: true })
  }
}, 30_000)
