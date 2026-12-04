/** Validate QG request fields and project only documented account response data. */
import { brandString } from '@deepseek-ai/dsh-brand'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { z } from 'zod'
import type { QgBalance, QgKeyId, QgKeyInfo, QgUsage, QgUsageQuery } from './types.ts'

/** Monotonic request deadline and upper limit for server-directed cooldown, in milliseconds. */
export interface Config {
  /** HTTPS base URL ending in `/v1`. */
  baseUrl: string
  /** Maximum HTTP time, including response body. */
  requestTimeoutMs: number
  /** Maximum local cooldown after a 429. */
  maxCooldownMs: number
}

/** Resolved and validated HTTPS deployment settings. */
export interface Spec extends Config { base: URL }

/**
 * Validate settings before exposing the account service.
 * @param config - the Desktop profile's account settings.
 * @returns the validated HTTPS URL and limits.
 */
export function resolveAccountConfig(config: Config): Spec {
  const base = URL.parse(config.baseUrl)
  if (base?.protocol !== 'https:' || base.username !== '' || base.password !== ''
    || base.href !== `${base.origin}${base.pathname}` || !['/v1', '/v1/'].includes(base.pathname)) {
    throw new HarnessError('QG account baseUrl must be HTTPS ending in /v1, without credentials, query or fragment.', 'QG_ACCOUNT_CONFIG')
  }
  for (const limit of [config.requestTimeoutMs, config.maxCooldownMs]) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 2_147_483_647) {
      throw new HarnessError('QG account time limits must be positive integer milliseconds within the Node timer range.', 'QG_ACCOUNT_CONFIG')
    }
  }
  base.pathname = '/v1/'
  return { ...config, base }
}

const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/u).nullable()
const counter = z.int().nonnegative().nullable()
const date = z.iso.datetime({ offset: true }).refine(value => /T\d{2}:\d{2}:\d{2}/u.test(value))
const scope = z.enum(['user', 'key'])
const bounds = z.object({ from: date.optional(), to: date.optional(), scope: scope.optional() })
const day = 86_400_000

/** Allowlisted balance projection. */
export const balance: z.ZodType<QgBalance> = z.object({ currency: z.literal('BRL'), available: decimal, default: decimal, bonus: decimal })

/** Allowlisted usage projection, with overflow rejected instead of silently rounding a total. */
export const usage: z.ZodType<QgUsage> = z.object({ from: date, to: date, scope, requests: counter,
  input_tokens: counter, output_tokens: counter, cached_input_tokens: counter,
}).transform((row, ctx) => {
  const total = row.input_tokens === null || row.output_tokens === null ? null : row.input_tokens + row.output_tokens
  if (total !== null && !Number.isSafeInteger(total)) {
    ctx.addIssue({ code: 'custom', message: 'Usage total exceeds the safe integer range' })
    return z.NEVER
  }
  return { ...row, total_tokens: total }
})

/** Allowlisted key metadata; additional upstream fields are ignored. */
export const keyInfo: z.ZodType<QgKeyInfo> = z.object({
  id: z.string().min(1).transform(value => brandString<QgKeyId>(value)).nullable(),
  name: z.string().nullable(), key_prefix: z.string().nullable(), created_at: date.nullable(),
  allowed_models: z.array(z.string()).nullable(), plan: z.object({ code: z.string().nullable(), type: z.string().nullable() }).nullable(),
  limits: z.record(z.string(), counter).nullable().optional(),
}).transform(({ limits, ...rest }) => ({ ...rest, ...(limits === undefined ? {} : { limits }) }))

function timestamp(value: string): { whole: number; fraction: string; utc: string } | undefined {
  const fraction = (value.match(/\.(\d+)/u)?.[1] ?? '').replace(/0+$/u, '')
  const whole = Date.parse(value.replace(/\.\d+/u, ''))
  if (!Number.isFinite(whole)) return undefined
  const iso = new Date(whole).toISOString()
  if (iso.length !== 24) return undefined
  return { whole, fraction, utc: `${iso.slice(0, 19)}${fraction === '' ? '' : `.${fraction}`}Z` }
}

/**
 * Encode equivalent usage windows identically without dropping sub-millisecond precision.
 * @param query - user-supplied query.
 * @param now - wall time in milliseconds to check partially specified windows.
 * @returns the canonical field order, or undefined for invalid input.
 */
export function usagePath(query: QgUsageQuery, now: number): string | undefined {
  const parsed = bounds.safeParse(query)
  if (!parsed.success) return undefined
  const { from, to, scope } = parsed.data
  const start = from === undefined ? undefined : timestamp(from)
  const end = to === undefined ? undefined : timestamp(to)
  if ((from !== undefined && start === undefined) || (to !== undefined && end === undefined)) return undefined
  if (start !== undefined) {
    const whole = end?.whole ?? Math.floor(now / 1000) * 1000
    const fraction = end?.fraction ?? String(now % 1000).padStart(3, '0').replace(/0+$/u, '')
    const delta = whole - start.whole
    if (delta < 0 || delta > 31 * day || (delta === 0 && fraction < start.fraction)
      || (delta === 31 * day && fraction > start.fraction)) return undefined
  }
  const params = new URLSearchParams({ scope: scope ?? 'user' })
  if (start !== undefined) params.set('from', start.utc)
  if (end !== undefined) params.set('to', end.utc)
  return `usage?${params}`
}

/**
 * Bound a server-provided delay, without adding a local default on missing or invalid headers.
 * @param value - the Retry-After field.
 * @param now - current wall time in milliseconds.
 * @param max - maximum cooldown in milliseconds.
 * @returns the bounded delay, or null for an unusable header.
 */
export function retryAfter(value: string | null, now: number, max: number): number | null {
  if (value === null) return null
  if (/^\d+$/u.test(value)) return Math.min(Number(value) * 1000, max)
  if (!/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/u.test(value)) return null
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.min(Math.max(date - now, 0), max) : null
}
