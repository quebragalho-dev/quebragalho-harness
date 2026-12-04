import { randomUUID } from 'node:crypto'
import { createServer, type RequestListener } from 'node:http'
import { once } from 'node:events'
import { Context } from '@deepseek-ai/cordis'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import LlmRuntime, { type StreamChunk } from '@deepseek-ai/dsh-llm'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { MemoryCredentials } from '../../../credentials/credentials/tests/memory.ts'
import * as Qg from '../src/index.ts'

const record = credentialKey('qg-account', 'default')
const request = { provider: 'qg', model: 'model', messages: [] }
const models = JSON.stringify({ data: [{ id: request.model }] })

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

async function collect(stream: AsyncIterable<StreamChunk>) {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

async function fixture(handle: RequestListener) {
  vi.stubEnv('OPENAI_API_KEY', randomUUID())
  vi.stubEnv('QG_API_KEY', randomUUID())
  const server = createServer(handle)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  onTestFinished(async () => {
    const closed = once(server, 'close')
    server.close(); server.closeAllConnections()
    await closed
  })
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw new Error('Expected loopback port')
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(MemoryCredentials)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(Qg, { baseURL: `http://127.0.0.1:${addr.port}/v1` }).await()
  return ctx
}

it('fails without a vault record, even with both ambient keys, before any HTTP request', async () => {
  let hits = 0
  const ctx = await fixture((_req, res) => { hits++; res.end(models) })
  expect(await collect(ctx.llm.stream(request))).toMatchObject([{ type: 'finish', reason: { failure: { code: 'MISSING_CREDENTIAL' } } }])
  expect(hits).toBe(0)

  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const prepared = await ctx.llm.prepareCall(request)
  await ctx.credentials.deleteRecord(record)
  const chunks = await collect(prepared.stream({ ...request, ...prepared.config }))
  expect(chunks).toMatchObject([{ type: 'finish', reason: { failure: { code: 'MISSING_CREDENTIAL' } } }])
  expect(hits).toBe(1) // Only preparation's catalog read; dispatch never reached the server.
})

it('uses only the current vault Bearer for both endpoints and streams content before completion', async () => {
  let key = randomUUID()
  const received: [string | undefined, boolean][] = []
  const finish = Promise.withResolvers<undefined>()
  const ctx = await fixture((req, res) => {
    received.push([req.url, req.headers.authorization === `Bearer ${key}` && req.headers['x-api-key'] === undefined])
    if (req.url === '/v1/models') { res.end(models); return }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.write('data: {"choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":null}]}\n\n')
    void finish.promise.then(() => { res.end('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n') })
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key }))
  await ctx.llm.listModels('qg')
  key = randomUUID()
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key }))
  const chunks = []
  for await (const chunk of ctx.llm.stream(request)) {
    chunks.push(chunk)
    if (chunk.type === 'text-delta') finish.resolve(undefined)
  }
  expect(chunks).toContainEqual(expect.objectContaining({ type: 'text-delta', text: 'hello' }))
  expect(chunks.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'stop' } })
  expect(received).toEqual([['/v1/models', true], ['/v1/models', true], ['/v1/chat/completions', true]])
})

it('streams reasoning without offering effort levels that the catalog did not disclose', async () => {
  const ctx = await fixture((req, res) => {
    if (req.url === '/v1/models') { res.end(JSON.stringify({ data: [{ id: request.model, capabilities: { reasoning: true } }] })); return }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"index":0,"delta":{"reasoning_content":"thinking","content":"hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  expect((await ctx.llm.resolveModelInfo('qg', request.model)).reasoning).toBeUndefined()
  const chunks = await collect(ctx.llm.stream(request))
  expect(chunks).toContainEqual(expect.objectContaining({ type: 'reasoning-delta', text: 'thinking' }))
  expect(chunks).toContainEqual(expect.objectContaining({ type: 'text-delta', text: 'hello' }))
  expect(chunks.at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'stop' } })
})

it.each([[401, 'INVALID_CREDENTIAL'], [403, 'AUTH'], [429, 'RATE_LIMIT'], [503, 'SERVER']] as const)(
  'retains HTTP %i facts for both catalog and inference', async (status, code) => {
    let catalogError = true
    const ctx = await fixture((req, res) => {
      if (req.url === '/v1/models' && !catalogError) { res.end(models); return }
      res.writeHead(status, { 'Retry-After': '7' }); res.end('{}')
    })
    await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
    const failure = { code, status, ...status === 429 ? { providerRetryAfterMs: 7000 } : {} }
    await expect(ctx.llm.listModels('qg')).rejects.toMatchObject({ name: 'LlmError', failure })
    catalogError = false
    expect((await collect(ctx.llm.stream(request))).at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'error', failure } })
  },
)

it('refreshes the catalog at 30 seconds', async () => {
  let hits = 0
  const ctx = await fixture((_req, res) => { res.end(JSON.stringify({ data: [{ id: String(++hits) }] })) })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const now = vi.spyOn(Date, 'now').mockReturnValue(100)
  expect(await ctx.llm.listModels('qg')).toMatchObject([{ id: '1' }])
  now.mockReturnValue(30099)
  expect(await ctx.llm.listModels('qg')).toMatchObject([{ id: '1' }])
  now.mockReturnValue(30100)
  expect(await ctx.llm.listModels('qg')).toMatchObject([{ id: '2' }])
})

it('aborts the in-flight completion and closes its connection', async () => {
  const started = Promise.withResolvers<undefined>()
  const closed = Promise.withResolvers<undefined>()
  const ctx = await fixture((req, res) => {
    if (req.url === '/v1/models') { res.end(models); return }
    res.once('close', () => { closed.resolve(undefined) }); started.resolve(undefined)
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const controller = new AbortController()
  const chunks = collect(ctx.llm.stream({ ...request, signal: controller.signal }))
  await started.promise
  controller.abort()
  expect((await chunks).at(-1)).toMatchObject({ type: 'finish', reason: { kind: 'aborted' } })
  await closed.promise
})
