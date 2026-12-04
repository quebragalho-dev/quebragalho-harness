import type { Volatile } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { LlmError } from '@deepseek-ai/dsh-llm'

/** Validated deployment settings for the QG provider. */
export interface Config {
  /** API root including `/v1`, without credentials, query or fragment. HTTP is allowed only on loopback. */
  baseURL: Volatile<string>
  /** Explicit fallback required by pi-ai for an undisclosed context capacity. */
  defaultContextWindow: Volatile<number>
  /** Explicit fallback required by pi-ai for an undisclosed output capacity. */
  defaultMaxTokens: Volatile<number>
  /** Maximum age of the in-memory `/models` response. */
  catalogMaxAgeMs: Volatile<number>
  /** Request deadline for one catalog read. */
  catalogTimeoutMs: Volatile<number>
}

function apiRoot(value: string): string {
  const url = URL.parse(value)
  if (url && (url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)))
    && !url.username && !url.password && !/[?#]/u.test(url.href)) return url.href
  throw new LlmError('baseURL must use HTTPS (HTTP only on loopback) and contain no credentials, query or fragment.', 'INVALID_CONFIG')
}

export const Config = z.object({
  baseURL: z.transform(z.string(), apiRoot).default('https://api.quebragalho.dev/v1').volatile(),
  defaultContextWindow: z.number().step(1).min(1).default(128000).volatile(),
  defaultMaxTokens: z.number().step(1).min(1).default(8192).volatile(),
  catalogMaxAgeMs: z.number().step(1).min(0).max(30000).default(30000).volatile(),
  catalogTimeoutMs: z.number().step(1).min(1).default(10000).volatile(),
})

/** Plain configuration values detached from Cordis live wrappers. */
export interface Options {
  baseURL?: string
  defaultContextWindow?: number
  defaultMaxTokens?: number
  catalogMaxAgeMs?: number
  catalogTimeoutMs?: number
}

/**
 * Resolve a validated configuration snapshot.
 * @param config - live Cordis configuration.
 * @returns detached scalar configuration values.
 */
export function plainOptions(config: Config): Required<Options> {
  return {
    baseURL: config.baseURL.get(),
    defaultContextWindow: config.defaultContextWindow.get(),
    defaultMaxTokens: config.defaultMaxTokens.get(),
    catalogMaxAgeMs: config.catalogMaxAgeMs.get(),
    catalogTimeoutMs: config.catalogTimeoutMs.get(),
  }
}
