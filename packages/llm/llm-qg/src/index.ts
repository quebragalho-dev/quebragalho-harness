/** Desktop vault authentication and account-specific models for the Quebra-Galho route. */
import { hash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import { attributionHeaders, LlmAdapter, LlmError } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, LlmResolvedModelInfo, PreparedAdapterCall, ReasoningEffortId, StreamChunk } from '@deepseek-ai/dsh-llm'
import { brandString } from '@deepseek-ai/dsh-brand'
import { PiAiAdapter, type PiAiAdapterOptions, type PiAiReasoningEfforts, type ResolvedPiAiProviderProfile } from '@deepseek-ai/dsh-llm-pi-ai'
import { resolveProfiles } from '@deepseek-ai/dsh-llm-pi-ai/profiles'
import { Config, plainOptions, type Options } from './config.ts'
import { parseCatalog, type QgCatalogEntry } from './catalog.ts'
import { qgCostBrl } from './pricing.ts'

export { Config } from './config.ts'
export type { Options } from './config.ts'
export const name = 'llm-qg'
export const inject = ['llm', 'credentials']

const CREDENTIAL = credentialKey('qg-account', 'default')
function rejectWrite(): Promise<never> {
  return Promise.reject(new LlmError('QG credentials are managed by the Desktop vault', 'AUTH'))
}
const auth: PiAiAdapterOptions['auth'] = {
  credentials: { read: () => Promise.resolve(undefined), list: () => Promise.resolve([]), modify: rejectWrite, delete: rejectWrite },
  authContext: { env: () => Promise.resolve(undefined), fileExists: () => Promise.resolve(false) },
}

function httpError(response: Response): LlmError {
  const { status } = response
  const after = response.headers.get('retry-after')
  const ms = after === null ? NaN : /^\d+$/u.test(after) ? Number(after) * 1000 : Date.parse(after) - Date.now()
  const facts = { status, ...Number.isFinite(ms) && ms > 0 ? { providerRetryAfterMs: ms } : {} }
  switch (status) {
    case 401: return new LlmError('The saved Quebra-Galho key is invalid. Sign in again.', 'INVALID_CREDENTIAL', facts)
    case 403: return new LlmError('Your Quebra-Galho account cannot access this resource.', 'AUTH', facts)
    case 429: return new LlmError('Quebra-Galho rate limit reached. Wait before trying again.', 'RATE_LIMIT', facts)
    default: return status >= 500
      ? new LlmError('Quebra-Galho is temporarily unavailable. Try again later.', 'SERVER', facts)
      : new LlmError('Quebra-Galho rejected the request.', 'INVALID_REQUEST', facts)
  }
}

async function loadCatalog(options: Required<Options>, key: string, signal?: AbortSignal): Promise<readonly QgCatalogEntry[]> {
  const timeout = AbortSignal.timeout(options.catalogTimeoutMs)
  try {
    const response = await fetch(`${options.baseURL.replace(/\/$/u, '')}/models`, {
      signal: signal === undefined ? timeout : AbortSignal.any([signal, timeout]), redirect: 'error',
      headers: { ...attributionHeaders(), Accept: 'application/json', Authorization: `Bearer ${key}` },
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw httpError(response)
    }
    return parseCatalog(await response.json())
  } catch (error) {
    if (signal?.aborted) throw new LlmError('Quebra-Galho model discovery was cancelled.', 'ABORTED')
    if (timeout.aborted) throw new LlmError('Quebra-Galho model discovery timed out.', 'TIMEOUT')
    if (error instanceof LlmError) throw error
    if (error instanceof SyntaxError) throw new LlmError('Invalid Quebra-Galho model catalog.', 'SERVER')
    throw new LlmError('Could not read the Quebra-Galho model catalog.', 'TRANSPORT')
  }
}

function rewriteReasoningPayload(init: RequestInit | undefined, effort: string | undefined): RequestInit | undefined {
  if (init === undefined || effort === undefined || effort === 'off' || typeof init.body !== 'string') return init
  let body: unknown
  try {
    body = JSON.parse(init.body)
  } catch (_error) {
    return init
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return init
  return { ...init, body: JSON.stringify({ ...body, reasoning_effort: effort }) }
}

function describe(entry: QgCatalogEntry): LlmResolvedModelInfo {
  const reasoning = entry.reasoningEfforts?.length === 0 || entry.reasoningEfforts === undefined ? undefined : {
    efforts: [
      { id: brandString<ReasoningEffortId>('off'), name: 'Off' },
      ...entry.reasoningEfforts.map(effort => ({
        id: brandString<ReasoningEffortId>(effort),
        name: effort.charAt(0).toUpperCase() + effort.slice(1),
      })),
    ],
    ...entry.defaultReasoningEffort === undefined ? {} : { defaultEffort: brandString<ReasoningEffortId>(entry.defaultReasoningEffort) },
  }
  return {
    provider: 'qg', id: entry.id, name: entry.name,
    ...entry.contextWindow === undefined ? {} : { context: { contextWindow: entry.contextWindow } },
    ...entry.maxTokens === undefined ? {} : { defaultMaxTokens: entry.maxTokens },
    ...entry.inputModalities === undefined ? {} : { inputModalities: entry.inputModalities },
    ...reasoning === undefined ? {} : { reasoning },
  }
}

class QgAdapter extends LlmAdapter {
  private cached?: { identity: string; expires: number; entries: readonly QgCatalogEntry[] }
  private loading?: { identity: string; signal?: AbortSignal; entries: Promise<readonly QgCatalogEntry[]> }

  constructor(private readonly ctx: Context, private readonly config: Config) { super() }

  override providerInfo() { return { id: 'qg', name: 'Quebra-Galho' } }

  private async resolveKey(): Promise<string> {
    const record = await this.ctx.credentials.readRecord(CREDENTIAL)
    if (record?.kind !== 'api-key' || !record.key) throw new LlmError('Sign in to Quebra-Galho to use this provider.', 'MISSING_CREDENTIAL')
    return record.key
  }

  async catalog(signal?: AbortSignal): Promise<readonly QgCatalogEntry[]> {
    const options = plainOptions(this.config)
    const key = await this.resolveKey()
    const identity = `${options.baseURL}:${hash('sha256', key)}`
    signal?.throwIfAborted()
    if (this.cached?.identity === identity && this.cached.expires > Date.now()) return this.cached.entries
    if (this.loading?.identity === identity && this.loading.signal === signal) return this.loading.entries
    const entries = loadCatalog(options, key, signal)
    const load = this.loading = { identity, entries, ...signal === undefined ? {} : { signal } }
    try {
      const result = await entries
      if (this.loading === load) this.cached = { identity, expires: Date.now() + options.catalogMaxAgeMs, entries: result }
      return result
    } finally {
      if (this.loading === load) delete this.loading
    }
  }

  override async listModels() { return (await this.catalog()).map(entry => ({ ...entry, provider: 'qg' })) }

  private async model(id: string, signal?: AbortSignal): Promise<QgCatalogEntry> {
    const entry = (await this.catalog(signal)).find(row => row.id === id)
    if (!entry) throw new LlmError('This model is not in the Quebra-Galho account catalog.', 'UNKNOWN_MODEL')
    return entry
  }

  override async resolveModel(_provider: string, model: string, signal?: AbortSignal) { return describe(await this.model(model, signal)) }

  override async prepareCall(_provider: string, model: string, signal?: AbortSignal): Promise<PreparedAdapterCall> {
    const settings = plainOptions(this.config)
    const entry = await this.model(model, signal)
    const reasoningEfforts: PiAiReasoningEfforts | undefined = entry.reasoningEfforts?.length === 0 || entry.reasoningEfforts === undefined
      ? undefined
      : { off: null, ...Object.fromEntries(entry.reasoningEfforts
        .filter(effort => effort !== 'ultra')
        .map(effort => [effort, effort])),
      ...entry.reasoningEfforts.includes('ultra') && !entry.reasoningEfforts.includes('max') ? { max: 'ultra' } : {},
      }
    const profile = resolveProfiles({ qg: {
      displayName: 'Quebra-Galho', api: 'openai-completions', baseURL: settings.baseURL,
      defaultContextWindow: settings.defaultContextWindow, defaultMaxTokens: settings.defaultMaxTokens,
      models: [{ id: entry.id, name: entry.name,
        ...entry.contextWindow === undefined ? {} : { contextWindow: entry.contextWindow },
        ...entry.maxTokens === undefined ? {} : { maxTokens: entry.maxTokens },
        ...entry.inputModalities === undefined ? {} : { input: [...entry.inputModalities] },
        ...reasoningEfforts === undefined ? {} : { reasoningEfforts },
      }],
    } }).get('qg')
    const provider = profile?.piProvider
    if (!profile || !provider) throw new LlmError('Could not configure the Quebra-Galho transport.', 'INVALID_CONFIG')
    return { model: describe(entry), stream: request => this.dispatch(profile, provider, request, entry) }
  }

  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const call = await this.prepareCall(options.provider, options.model, options.signal)
    yield* call.stream(options)
  }

  private async *dispatch(profile: ResolvedPiAiProviderProfile, provider: NonNullable<ResolvedPiAiProviderProfile['piProvider']>,
    request: GenerateOptions, entry: QgCatalogEntry): AsyncIterable<StreamChunk> {
    // pi-ai discards HTTP headers when converting SDK exceptions into finish events.
    let failure: LlmError | undefined
    const wireReasoningEffort = request.reasoningEffort === undefined || request.reasoningEffort === 'off'
      ? undefined : String(request.reasoningEffort)
    const profiles = new Map<string, ResolvedPiAiProviderProfile>([['qg', { ...profile, piProvider: {
      ...provider, streamSimple: (model, context, options) => provider.streamSimple(model, context, { ...options,
        fetch: async (url, init) => {
          const response = await fetch(url, { ...rewriteReasoningPayload(init, wireReasoningEffort), redirect: 'error' })
          if (!response.ok) {
            failure = httpError(response)
            await response.body?.cancel()
            return new Response(null, { status: response.status })
          }
          return response
        },
      }),
    } }]])
    const adapter = new PiAiAdapter({ profiles: () => profiles, resolveApiKey: () => this.resolveKey(), auth,
      resolveAttachments: () => this.ctx.get('attachments') })
    const adapterRequest = request.reasoningEffort === 'ultra'
      ? { ...request, reasoningEffort: brandString<ReasoningEffortId>('max') }
      : request
    for await (const chunk of adapter.stream(adapterRequest)) {
      if (failure) throw failure
      if (chunk.type === 'usage') {
        const costBrl = qgCostBrl(entry, chunk.usage)
        yield { ...chunk, usage: { ...chunk.usage, ...costBrl === undefined ? {} : { costBrl } } }
      } else {
        yield chunk
      }
    }
  }
}

export function apply(ctx: Context, config: Config): void {
  const adapter = new QgAdapter(ctx, config)
  ctx.llm.registerConfigurableProviders([{ provider: 'qg', displayName: 'Quebra-Galho', settingsNs: name, settingsPath: [] }])
  ctx.llm.registerAdapter(['qg'], adapter)
  ctx.llm.registerModelDiscovery(name, (_request, signal) => adapter.catalog(signal))
}
