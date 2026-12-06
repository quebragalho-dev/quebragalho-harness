import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import LlmRuntime, { type ReasoningEffortId, type StreamChunk } from '@deepseek-ai/dsh-llm'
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

type TestRequestHandler = (req: IncomingMessage, res: ServerResponse) => void | Promise<void>

async function fixture(handle: TestRequestHandler) {
  vi.stubEnv('OPENAI_API_KEY', randomUUID())
  vi.stubEnv('QG_API_KEY', randomUUID())
  const server = createServer((req, res) => { void handle(req, res) })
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

it('maps the CLI legacy cached-input pricing spelling into BRL cost', async () => {
  const ctx = await fixture((req, res) => {
    if (req.url === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: request.model, pricing_brl: { currency: 'BRL', input: '2', output: '4', input_cached: '0.5' } }] }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":null}]}\n\ndata: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12,"prompt_tokens_details":{"cached_tokens":3}}}\n\ndata: [DONE]\n\n')
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const chunks = await collect(ctx.llm.stream(request))
  expect(chunks).toContainEqual({ type: 'usage', usage: { inputTokens: 7, outputTokens: 2, totalTokens: 12, cacheReadTokens: 3, costBrl: '0.0000235' } })
})

it('maps QG cache usage and exposes the catalog-priced BRL cost', async () => {
  const ctx = await fixture((req, res) => {
    if (req.url === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: request.model, pricing_brl: { currency: 'BRL', input: '2', output: '4', cached_input: '0.5' } }] }))
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":null}]}\n\n'
      + 'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12,"prompt_tokens_details":{"cached_tokens":3}}}\n\ndata: [DONE]\n\n')
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const chunks = await collect(ctx.llm.stream(request))
  expect(chunks).toContainEqual({ type: 'usage', usage: { inputTokens: 7, outputTokens: 2, totalTokens: 12, cacheReadTokens: 3, costBrl: '0.0000235' } })
})

it('exposes QG reasoning efforts and forwards the selected wire value', async () => {
  let body: Record<string, unknown> | undefined
  const ctx = await fixture(async (req, res) => {
    if (req.url === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: request.model, capabilities: { reasoning: true }, reasoning_efforts: ['low', 'high'], default_reasoning_level: 'high' }] }))
      return
    }
    body = JSON.parse(await new Promise<string>((resolve) => {
      let text = ''
      req.on('data', (chunk) => { text += String(chunk) })
      req.on('end', () => { resolve(text) })
    })) as Record<string, unknown>
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const info = await ctx.llm.resolveModelInfo('qg', request.model)
  expect(info.reasoning).toMatchObject({ efforts: [{ id: 'off' }, { id: 'low' }, { id: 'high' }], defaultEffort: 'high' })
  await collect(ctx.llm.stream({ ...request, reasoningEffort: brandString<ReasoningEffortId>('high') }))
  expect(body?.['reasoning_effort']).toBe('high')
})

it('uses the CLI fallback levels and forwards the selected level', async () => {
  let body: Record<string, unknown> | undefined
  const ctx = await fixture(async (req, res) => {
    if (req.url === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: 'gpt-6-luna', capabilities: { reasoning: true } }] }))
      return
    }
    body = JSON.parse(await new Promise<string>((resolve) => {
      let text = ''
      req.on('data', (chunk) => { text += String(chunk) })
      req.on('end', () => { resolve(text) })
    })) as Record<string, unknown>
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const info = await ctx.llm.resolveModelInfo('qg', 'gpt-6-luna')
  expect(info.reasoning).toMatchObject({ efforts: [{ id: 'off' }, { id: 'minimal' }, { id: 'low' }, { id: 'medium' }, { id: 'high' }], defaultEffort: 'minimal' })
  await collect(ctx.llm.stream({ ...request, model: 'gpt-6-luna', reasoningEffort: brandString<ReasoningEffortId>('medium') }))
  expect(body?.['reasoning_effort']).toBe('medium')
})

it('presents QG ultra and sends its pi-ai max equivalent', async () => {
  let body: Record<string, unknown> | undefined
  const ctx = await fixture(async (req, res) => {
    if (req.url === '/v1/models') {
      res.end(JSON.stringify({ data: [{ id: request.model, capabilities: { reasoning: true }, reasoning_efforts: ['max', 'ultra'], default_reasoning_level: 'ultra' }] }))
      return
    }
    body = JSON.parse(await new Promise<string>((resolve) => {
      let text = ''
      req.on('data', (chunk) => { text += String(chunk) })
      req.on('end', () => { resolve(text) })
    })) as Record<string, unknown>
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    res.end('data: {"choices":[{"index":0,"delta":{"content":"hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  await ctx.credentials.modifyRecord(record, () => Promise.resolve({ kind: 'api-key', key: randomUUID() }))
  const info = await ctx.llm.resolveModelInfo('qg', request.model)
  expect(info.reasoning).toMatchObject({ efforts: [{ id: 'off' }, { id: 'max' }, { id: 'ultra' }], defaultEffort: 'ultra' })
  await collect(ctx.llm.stream({ ...request, reasoningEffort: brandString<ReasoningEffortId>('max') }))
  expect(body?.['reasoning_effort']).toBe('max')
  await collect(ctx.llm.stream({ ...request, reasoningEffort: brandString<ReasoningEffortId>('ultra') }))
  expect(body?.['reasoning_effort']).toBe('ultra')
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
