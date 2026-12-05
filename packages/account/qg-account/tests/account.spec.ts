/** QG account reads and logout against loopback HTTPS and a disposable vault. */
import { Context } from '@deepseek-ai/cordis'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local'
import type { PeerId, RemoteInvocation } from '@deepseek-ai/dsh-typert-protocol'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getCACertificates, setDefaultCACertificates } from 'node:tls'
import { generate } from 'selfsigned'
import { expect, it, onTestFinished, vi } from 'vitest'
import Account from '../src/index.ts'
import { resolveAccountConfig } from '../src/protocol.ts'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface PrincipalMap { 'qg-test-guest': { kind: 'qg-test-guest' } }
}

const key = credentialKey('qg-account', 'default')
const secret = 'qg-sk-fixture-private'
const wallet = { currency: 'BRL', available: '27.10000123456789', default: null, bonus: '0' }
const usage = { from: '2026-10-01T03:00:00Z', to: '2026-10-02T03:00:00Z', scope: 'user',
  requests: 42, input_tokens: 120_000, output_tokens: 8_000, cached_input_tokens: 30_000 }
const metadata = { id: 'fixture-key', name: 'Laptop', created_at: '2026-10-08T12:00:00Z', key_prefix: 'qg-sk-fixture',
  allowed_models: null, plan: { code: 'free', type: 'prepaid' }, limits: { rpm: 0 } }
const tls = generate([{ name: 'commonName', value: 'localhost' }], {
  keySize: 2048, extensions: [{ name: 'subjectAltName', altNames: [{ type: 7, ip: '127.0.0.1' }] }],
})

interface Response { body: unknown; status?: number; headers?: Record<string, string>; wait?: Promise<void> }

async function fixture(replies: Response[] = [], requestTimeoutMs = 5000) {
  const roots = getCACertificates('default')
  setDefaultCACertificates([...roots, tls.cert])
  const paths: (string | undefined)[] = []
  const authorizations: (string | undefined)[] = []
  const server = createServer({ key: tls.private, cert: tls.cert }, (request, response) => {
    paths.push(request.url)
    authorizations.push(request.headers.authorization)
    const reply: Response = replies.shift() ?? { body: wallet }
    const send = (): void => {
      if (!response.destroyed) response.writeHead(reply.status ?? 200, reply.headers).end(JSON.stringify(reply.body))
    }
    if (reply.wait === undefined) send()
    else void reply.wait.then(send)
  }).listen(0, '127.0.0.1')
  const dir = await mkdtemp(join(tmpdir(), 'qg-account-test-'))
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await new Promise<void>((resolve) => { server.close(() => { resolve() }); server.closeAllConnections() })
    setDefaultCACertificates(roots)
    vi.restoreAllMocks()
    await rm(dir, { recursive: true, force: true })
  })
  if (!server.listening) await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('missing HTTPS server')
  let value: string | undefined = secret
  let rejectDelete = false
  const cancellation = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const resume = vi.fn()
  LocalCredentialProvider.provideVault(ctx, { key, accepts: () => true, open: async () => ({
    read: async () => value,
    write: async (next) => { value = next },
    remove: async () => { if (rejectDelete) throw new Error(secret); value = undefined },
  }) })
  ctx.provide('qgAccountLogin', { pause: cancellation, resume })
  await ctx.plugin(LocalCredentialProvider, { path: join(dir, 'credentials.yml'), watch: false })
  const baseUrl = `https://127.0.0.1:${address.port}/v1`
  await ctx.plugin(Account, { baseUrl, requestTimeoutMs, maxCooldownMs: 10_000 })
  return { ctx, account: ctx.qgAccount, paths, authorizations, cancellation, resume,
    failDelete: (fail: boolean) => { rejectDelete = fail } }
}

it('rejects insecure origins, ambiguous base URLs and invalid deployment deadlines', () => {
  const valid = { baseUrl: 'https://127.0.0.1/v1', requestTimeoutMs: 5000, maxCooldownMs: 10_000 }
  for (const config of [
    { ...valid, baseUrl: 'http://127.0.0.1/v1' }, { ...valid, baseUrl: 'https://user@127.0.0.1/v1' },
    { ...valid, baseUrl: 'https://127.0.0.1/v1?x=1' }, { ...valid, maxCooldownMs: 0 },
    { ...valid, requestTimeoutMs: 1.25 },
  ]) expect(() => resolveAccountConfig(config)).toThrow(expect.objectContaining({ code: 'QG_ACCOUNT_CONFIG' }))
})

it('projects only account fields, with precise money and no full credential', async () => {
  const f = await fixture([{ body: { ...wallet, ignored: secret } }, { body: usage }, { body: { ...usage, input_tokens: null } },
    { body: { ...metadata, key: secret, plan: { ...metadata.plan, future: secret } } }, { body: { ...metadata, name: secret } }])
  await expect(f.account.state()).resolves.toEqual({ status: 'configured', fileStorage: false })
  await expect(f.account.balance()).resolves.toEqual({ status: 'ready', value: wallet })
  await expect(f.account.usage({})).resolves.toEqual({ status: 'ready', value: { ...usage, total_tokens: 128_000 } })
  await expect(f.account.usage({})).resolves.toMatchObject({ value: { input_tokens: null, total_tokens: null } })
  await expect(f.account.keyInfo()).resolves.toEqual({ status: 'ready', value: metadata })
  await expect(f.account.keyInfo()).resolves.toEqual({ status: 'failed', code: 'protocol' })
  expect(f.paths).toEqual(['/v1/balance', '/v1/usage?scope=user', '/v1/usage?scope=user', '/v1/key', '/v1/key'])
  expect(f.authorizations).toEqual(Array<string>(5).fill(`Bearer ${secret}`))
})

it('denies even a guest with a bound Remote invocation before touching the vault or QG', async () => {
  const { ctx, paths, cancellation } = await fixture()
  const signal = new AbortController().signal
  const invocation: RemoteInvocation = {
    request: { namespace: 'qgAccount', method: 'state', args: {} }, service: 'qgAccount', signal,
    peer: { id: 'fixture-peer' as PeerId, ctx, principal: { kind: 'qg-test-guest' }, interactions: 'answer', signal, dispose: async () => {} },
    uplink: <In>(): AsyncIterable<In> => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ done: true, value: undefined }) }) }),
  }
  const guest = ctx.extend({ invocation }).qgAccount
  const attempts: (() => Promise<unknown>)[] = [() => guest.state(), () => guest.balance(), () => guest.usage({}),
    () => guest.keyInfo(), () => guest.signOut()]
  for (const attempt of attempts) {
    await expect(Promise.resolve().then(attempt)).rejects.toMatchObject({ code: 'qg-account/owner-required' })
  }
  expect(cancellation).not.toHaveBeenCalled()
  expect(paths).toEqual([])
})

it('rejects invalid usage windows without making a request', async () => {
  const f = await fixture()
  for (const range of [
    { from: 'yesterday' }, { from: '2026-02-30T03:00:00Z' },
    { from: '2026-10-02T03:00:00Z', to: '2026-10-01T03:00:00Z' },
    { from: '2026-10-01T03:00:00Z', to: '2026-11-01T03:00:01Z' },
    { from: '2026-10-01T03:00:00Z', to: '2026-11-01T03:00:00.0000001Z' },
  ]) await expect(f.account.usage(range)).resolves.toEqual({ status: 'failed', code: 'invalid-range' })
  expect(f.paths).toEqual([])
})

it('shares pending reads, never caches balance, and isolates credential changes', async () => {
  const first = Promise.withResolvers<undefined>()
  const f = await fixture([{ body: wallet, wait: first.promise }, { body: wallet }, { body: { ...wallet, available: '0' } }])
  const balance = f.account.balance()
  const second = f.account.balance()
  await vi.waitFor(() => { expect(f.paths).toEqual(['/v1/balance']) })
  first.resolve(undefined)
  await expect(Promise.all([balance, second])).resolves.toEqual(Array(2).fill({ status: 'ready', value: wallet }))
  await expect(f.account.balance()).resolves.toMatchObject({ value: wallet })
  await f.ctx.credentials.modifyRecord(key, async () => ({ kind: 'api-key', key: 'qg-sk-rotated' }))
  await expect(f.account.balance()).resolves.toMatchObject({ value: { available: '0' } })
  expect(f.authorizations).toEqual([`Bearer ${secret}`, `Bearer ${secret}`, 'Bearer qg-sk-rotated'])
})

it('coalesces equivalent usage windows expressed with different UTC offsets', async () => {
  const reply = Promise.withResolvers<undefined>()
  const f = await fixture([{ body: usage, wait: reply.promise }, { body: usage }])
  const from = '2026-10-01T03:00:00.0000001Z'
  const to = '2026-10-02T03:00:00Z'
  const first = f.account.usage({ from, to })
  const second = f.account.usage({ from: '2026-10-01T00:00:00.000000100-03:00', to, scope: 'user' })
  await vi.waitFor(() => { expect(f.paths).not.toHaveLength(0) })
  const distinct = f.account.usage({ from, to, scope: 'key' })
  try { await expect(distinct).resolves.toMatchObject({ status: 'ready' }) }
  finally { reply.resolve(undefined) }
  await expect(Promise.all([first, second])).resolves.toMatchObject([{ status: 'ready' }, { status: 'ready' }])
  expect(f.paths).toEqual(['user', 'key'].map(scope => `/v1/usage?${new URLSearchParams({ scope, from, to })}`))
})

it('discards a pending response on rotation and does not inherit the old credential cooldown', async () => {
  const late = Promise.withResolvers<undefined>()
  const f = await fixture([{ status: 429, headers: { 'retry-after': '10' }, body: {}, wait: late.promise }, { body: wallet }])
  const balance = f.account.balance()
  await vi.waitFor(() => { expect(f.paths).toEqual(['/v1/balance']) })
  await f.ctx.credentials.modifyRecord(key, async () => ({ kind: 'api-key', key: 'qg-sk-rotated' }))
  late.resolve(undefined)
  await expect(balance).resolves.toEqual({ status: 'unavailable' })
  await expect(f.account.balance()).resolves.toMatchObject({ value: wallet })
  expect(f.authorizations).toEqual([`Bearer ${secret}`, 'Bearer qg-sk-rotated'])
})

it('uses only the bounded Retry-After cooldown and never follows redirects', async () => {
  const f = await fixture([{ status: 429, headers: { 'retry-after': '60' }, body: { error: secret } },
    { status: 302, headers: { location: '/redirected' }, body: {} }, { status: 401, body: { error: secret } }])
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  await expect(f.account.balance()).resolves.toEqual({ status: 'rate-limited', retryAfterMs: 10_000 })
  now = 9_999
  await expect(f.account.keyInfo()).resolves.toEqual({ status: 'rate-limited', retryAfterMs: 1 })
  now = 10_000
  await expect(f.account.balance()).resolves.toEqual({ status: 'failed', code: 'protocol' })
  await expect(f.account.keyInfo()).resolves.toEqual({ status: 'failed', code: 'invalid-key' })
  expect(f.paths).toEqual(['/v1/balance', '/v1/balance', '/v1/key'])
})

it('accepts the HTTP-date form of Retry-After without following the wall clock after admission', async () => {
  const epoch = Date.parse('2026-11-01T03:00:00Z')
  const f = await fixture([{ status: 429, headers: { 'retry-after': new Date(epoch + 2_000).toUTCString() }, body: {} }])
  const time = vi.spyOn(Date, 'now').mockReturnValue(epoch)
  let now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  await expect(f.account.balance()).resolves.toEqual({ status: 'rate-limited', retryAfterMs: 2_000 })
  time.mockReturnValue(epoch + 30_000)
  now = 100
  await expect(f.account.balance()).resolves.toEqual({ status: 'rate-limited', retryAfterMs: 1_900 })
  expect(f.paths).toEqual(['/v1/balance'])
})

it('does not invent a delay on a 429 with an unusable Retry-After header', async () => {
  const f = await fixture([{ status: 429, headers: { 'retry-after': 'not-a-date' }, body: { error: secret } }, { body: wallet }])
  await expect(f.account.balance()).resolves.toEqual({ status: 'rate-limited', retryAfterMs: null })
  await expect(f.account.balance()).resolves.toEqual({ status: 'ready', value: wallet })
})

it('does not accept an oversized account response', async () => {
  const f = await fixture([{ body: { ...wallet, extra: '.'.repeat(1024 * 1024) } }])
  await expect(f.account.balance()).resolves.toEqual({ status: 'failed', code: 'protocol' })
})

it('does not wait past the configured HTTP deadline', async () => {
  const reply = Promise.withResolvers<undefined>()
  const f = await fixture([{ body: wallet, wait: reply.promise }], 100)
  try { await expect(f.account.balance()).resolves.toEqual({ status: 'failed', code: 'timeout' }) }
  finally { reply.resolve(undefined) }
})

it('closes reads immediately, waits for device login, and keeps storage failure blocked for retry', async () => {
  const stale = Promise.withResolvers<undefined>()
  const cancelled = Promise.withResolvers<undefined>()
  const f = await fixture([{ body: wallet, wait: stale.promise }])
  f.cancellation.mockReturnValueOnce(cancelled.promise)
  const balance = f.account.balance()
  await vi.waitFor(() => { expect(f.paths).toEqual(['/v1/balance']) })
  f.failDelete(true)
  const logout = f.account.signOut()
  await expect(f.account.balance()).resolves.toEqual({ status: 'unavailable' })
  expect((await f.ctx.credentials.readRecord(key))?.kind).toBe('api-key')
  await expect(balance).resolves.toEqual({ status: 'unavailable' })
  stale.resolve(undefined)
  cancelled.resolve(undefined)
  await expect(logout).resolves.toEqual({ status: 'failed', code: 'storage' })
  await expect(f.account.state()).resolves.toEqual({ status: 'sign-out-pending' })
  expect(f.resume).not.toHaveBeenCalled()
  f.failDelete(false)
  await expect(f.account.signOut()).resolves.toEqual({ status: 'signed-out', notice: 'key-still-valid' })
  expect(f.resume).toHaveBeenCalledOnce()
  await expect(f.account.state()).resolves.toEqual({ status: 'signed-out' })
  await expect(f.ctx.credentials.readRecord(key)).resolves.toBeUndefined()
  expect(f.paths).toEqual(['/v1/balance'])
})
