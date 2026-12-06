/** Exact decimal pricing for one QG model response. */
import type { TokenUsage } from '@deepseek-ai/dsh-llm'
import type { QgCatalogEntry } from './catalog.ts'

type Decimal = { digits: bigint; scale: number }

function parse(value: string): Decimal | undefined {
  if (!/^\d+(?:\.\d+)?$/u.test(value)) return undefined
  const [whole, fraction = ''] = value.split('.')
  return { digits: BigInt(`${whole}${fraction}`), scale: fraction.length }
}

function format(value: Decimal): string {
  if (value.digits === 0n) return '0'
  const raw = value.digits.toString().padStart(value.scale + 1, '0')
  if (value.scale === 0) return raw
  return `${raw.slice(0, -value.scale)}.${raw.slice(-value.scale).replace(/0+$/u, '')}`.replace(/\.$/u, '')
}

function add(left: string, right: string): string {
  const a = parse(left)
  const b = parse(right)
  if (a === undefined || b === undefined) return left
  const scale = Math.max(a.scale, b.scale)
  return format({
    digits: a.digits * 10n ** BigInt(scale - a.scale) + b.digits * 10n ** BigInt(scale - b.scale),
    scale,
  })
}

function charge(rate: string | null, tokens: number): string | undefined {
  if (tokens === 0) return '0'
  if (!Number.isSafeInteger(tokens) || tokens < 0 || rate === null) return undefined
  const parsed = parse(rate)
  if (parsed === undefined) return undefined
  return format({ digits: parsed.digits * BigInt(tokens), scale: parsed.scale + 6 })
}

/**
 * Calculate one QG response's BRL cost from the live catalog rate.
 * @param entry - model catalog entry containing BRL rates.
 * @param usage - disjoint provider token buckets.
 * @returns exact nonnegative decimal BRL amount, or undefined when a required rate is undisclosed.
 */
export function qgCostBrl(entry: QgCatalogEntry, usage: TokenUsage): string | undefined {
  const rates = entry.pricing_brl
  if (rates === null) return undefined
  const input = charge(rates.input, usage.inputTokens)
  const cached = charge(rates.cached_input, usage.cacheReadTokens ?? 0)
  const output = charge(rates.output, usage.outputTokens)
  if (input === undefined || cached === undefined || output === undefined) return undefined
  return add(add(input, cached), output)
}
