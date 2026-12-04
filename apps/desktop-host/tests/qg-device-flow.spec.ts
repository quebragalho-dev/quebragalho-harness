/** Device grant wire protocol against a disposable TLS server and a logical poll clock. */
import { once } from 'node:events'
import { createServer } from 'node:https'
import { getCACertificates, setDefaultCACertificates } from 'node:tls'
import { generate } from 'selfsigned'
import { expect, it, onTestFinished } from 'vitest'
import { runDeviceFlow, resolveDeviceConfig } from '../src/qg-device-flow.ts'
import { qgCredentialVault } from '../src/qg-vault.ts'

const synthetic = 'qg-sk-fixture-do-not-project'
const deviceCode = 'fixture-device-code-private'
const tls = generate([{ name: 'commonName', value: 'localhost' }], {
  keySize: 2048, extensions: [{ name: 'subjectAltName', altNames: [{ type: 7, ip: '127.0.0.1' }] }],
})

interface Reply { status?: number; body: object; headers?: Record<string, string>; pause?: Promise<undefined> }

async function fixture(
  replies: Reply[], challenge: Record<string, unknown> | ((origin: string) => Record<string, unknown>) = {}, requestTimeoutMs?: number,
) {
  const roots = getCACertificates('default')
  setDefaultCACertificates([...roots, tls.cert])
  onTestFinished(() => { setDefaultCACertificates(roots) })
  let now = 0
  const requests: { path: string | undefined; method: string | undefined; body: string; time: number }[] = []
  const server = createServer({ key: tls.private, cert: tls.cert }, (req, res) => {
    let body = ''
    req.setEncoding('utf8').on('data', (chunk: string) => { body += chunk })
    req.on('end', () => {
      requests.push({ path: req.url, method: req.method, body, time: now })
      const reply: Reply = req.url === '/code' ? { body: {
        device_code: deviceCode, user_code: 'ABCD-EFGH', verification_uri: `${origin}/connect`,
        verification_uri_complete: `${origin}/connect?user_code=ABCD-EFGH`, interval: 2, expires_in: 60,
        ...(typeof challenge === 'function' ? challenge(origin) : challenge),
      } } : replies.shift() ?? { status: 400, body: { error: 'authorization_pending' } }
      const respond = (): void => {
        if (res.destroyed) return
        res.writeHead(reply.status ?? 200, { 'content-type': 'application/json', ...reply.headers })
        res.end(JSON.stringify(reply.body))
      }
      if (reply.pause === undefined) respond()
      else void reply.pause.then(respond)
    })
  }).listen(0, '127.0.0.1')
  onTestFinished(async () => {
    const closed = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('missing test listener')
  const origin = `https://127.0.0.1:${String(address.port)}`
  const config = resolveDeviceConfig({ trustedOrigin: origin, deviceCodeUrl: `${origin}/code`, deviceTokenUrl: `${origin}/token`,
    ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs }) })
  const clock = {
    now: () => now,
    async wait(ms: number, signal: AbortSignal) { signal.throwIfAborted(); now += ms },
  }
  const updates: object[] = []
  const committed: string[] = []
  const abort = new AbortController()
  const run = (afterChallenge?: () => void, beforeCommit?: () => Promise<undefined>) => runDeviceFlow(config, clock, {
    signal: abort.signal,
    challenge(view) { updates.push(view); afterChallenge?.() },
    accepts: key => qgCredentialVault.accepts(key),
    async commit(key) { await beforeCommit?.(); committed.push(key) },
  })
  return { origin, run, requests, updates, committed, abort }
}

it('sends the CLI grant, follows the advertised interval, slows by 5 seconds, and honors 429', async () => {
  const f = await fixture([
    { status: 400, body: { error: 'authorization_pending' } },
    { status: 400, body: { error: 'slow_down' } },
    { status: 429, headers: { 'retry-after': '10' }, body: {} },
    { body: { access_token: synthetic, api_key: { id: 'metadata only' } } },
  ])
  await expect(f.run()).resolves.toBe('approved')
  expect(f.requests.map(row => [row.path, row.method, row.time])).toEqual([
    ['/code', 'POST', 0], ['/token', 'POST', 2000], ['/token', 'POST', 4000], ['/token', 'POST', 11000], ['/token', 'POST', 21000],
  ])
  expect(Object.fromEntries(new URLSearchParams(f.requests[0]?.body))).toEqual({ client_id: 'quebragalho-cli' })
  expect(Object.fromEntries(new URLSearchParams(f.requests[1]?.body))).toEqual({
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: 'quebragalho-cli', device_code: deviceCode,
  })
  expect(f.committed).toEqual([synthetic])
  expect(f.updates).toEqual([{ userCode: 'ABCD-EFGH', verificationUri: `${f.origin}/connect`, browserUrl: `${f.origin}/connect?user_code=ABCD-EFGH` }])
  expect(JSON.stringify(f.updates)).not.toContain(deviceCode)
  expect(JSON.stringify(f.updates)).not.toContain(synthetic)
})

it.each([
  ['access_denied', 'denied'], ['expired_token', 'expired'], ['unknown', 'error'],
] as const)('maps %s to %s without including upstream diagnostics', async (error, result) => {
  const f = await fixture([{ status: 400, body: { error, error_description: `${deviceCode} ${synthetic}` } }])
  await expect(f.run()).resolves.toBe(result)
  expect(f.committed).toEqual([])
})

it('expires locally instead of polling beyond the deadline', async () => {
  const f = await fixture([{ status: 429, headers: { 'retry-after': '600' }, body: {} }], { interval: 0.01, expires_in: 3 })
  await expect(f.run()).resolves.toBe('expired')
  expect(f.requests.map(row => row.time)).toEqual([0, 1000])
})

it('does not poll or commit after cancellation', async () => {
  const f = await fixture([{ body: { key: synthetic } }])
  await expect(f.run(() => { f.abort.abort() })).resolves.toBe('cancelled')
  expect(f.requests).toHaveLength(1)
  expect(f.committed).toEqual([])
})

it('falls back to the verification URI when the complete URI has another origin', async () => {
  const f = await fixture([{ body: { api_key: synthetic } }], { verification_uri_complete: 'https://another.example/connect' })
  await expect(f.run()).resolves.toBe('approved')
  expect(f.updates).toEqual([{ userCode: 'ABCD-EFGH', verificationUri: `${f.origin}/connect`, browserUrl: `${f.origin}/connect` }])
})

it.each(['another origin', 'private device code'])(
  'rejects a verification URI with %s before showing the challenge', async (fault) => {
    const f = await fixture([], origin => ({ verification_uri: fault === 'another origin'
      ? 'https://other.example/connect' : `${origin}/connect?device_code=${deviceCode}` }))
    await expect(f.run()).resolves.toBe('error')
    expect(f.updates).toEqual([])
    expect(f.requests).toHaveLength(1)
  },
)

it('does not follow a token redirect or commit an invalid key', async () => {
  const f = await fixture([
    { status: 307, headers: { location: '/unapproved' }, body: {} },
    { body: { key: 'not-qg' } },
  ])
  await expect(f.run()).resolves.toBe('error')
  await expect(f.run()).resolves.toBe('error')
  expect(f.requests.map(row => row.path)).toEqual(['/code', '/token', '/code', '/token'])
  expect(f.committed).toEqual([])
})

it('fails a stalled HTTPS poll at its request timeout', async () => {
  const resume = Promise.withResolvers<undefined>()
  const f = await fixture([{ body: { key: synthetic }, pause: resume.promise }], {}, 500)
  try {
    await expect(f.run()).resolves.toBe('error')
    expect(f.requests.map(request => request.path)).toEqual(['/code', '/token'])
    expect(f.committed).toEqual([])
  } finally { resume.resolve(undefined) }
})

it('finishes an already admitted vault commit even if cancellation arrives', async () => {
  const f = await fixture([{ body: { key: synthetic } }])
  const admitted = Promise.withResolvers<undefined>()
  const settle = Promise.withResolvers<undefined>()
  const result = f.run(undefined, () => { admitted.resolve(undefined); return settle.promise })
  await admitted.promise
  f.abort.abort()
  settle.resolve(undefined)
  await expect(result).resolves.toBe('approved')
  expect(f.committed).toEqual([synthetic])
})

it.each(['http://app.quebragalho.dev/token', 'https://other.example/token', 'https://foo@app.quebragalho.dev/token'])('rejects unapproved config URL %s', (deviceTokenUrl) => {
  expect(() => resolveDeviceConfig({ deviceTokenUrl })).toThrow('HTTPS')
})
