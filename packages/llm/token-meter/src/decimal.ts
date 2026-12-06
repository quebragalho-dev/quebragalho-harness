/** Exact nonnegative decimal helpers for provider billing fields. */

interface DecimalParts { digits: bigint; scale: number }

function parse(value: string): DecimalParts | undefined {
  if (!/^\d+(?:\.\d+)?$/u.test(value)) return undefined
  const [whole, fraction = ''] = value.split('.')
  return { digits: BigInt(`${whole}${fraction}`), scale: fraction.length }
}

function format(value: DecimalParts): string {
  if (value.digits === 0n) return '0'
  const raw = value.digits.toString().padStart(value.scale + 1, '0')
  if (value.scale === 0) return raw
  return `${raw.slice(0, -value.scale)}.${raw.slice(-value.scale).replace(/0+$/u, '')}`.replace(/\.$/u, '')
}

/**
 * Add two exact nonnegative decimal strings.
 * @param left - first decimal amount.
 * @param right - second decimal amount.
 * @returns canonical decimal sum, or undefined for malformed input.
 */
export function addDecimal(left: string, right: string): string | undefined {
  const a = parse(left)
  const b = parse(right)
  if (a === undefined || b === undefined) return undefined
  const scale = Math.max(a.scale, b.scale)
  return format({
    digits: a.digits * 10n ** BigInt(scale - a.scale) + b.digits * 10n ** BigInt(scale - b.scale),
    scale,
  })
}

/**
 * Subtract one exact decimal from another when the result is nonnegative.
 * @param left - minuend.
 * @param right - subtrahend.
 * @returns canonical decimal difference, or undefined when invalid or negative.
 */
export function subtractDecimal(left: string, right: string): string | undefined {
  const a = parse(left)
  const b = parse(right)
  if (a === undefined || b === undefined) return undefined
  const scale = Math.max(a.scale, b.scale)
  const leftDigits = a.digits * 10n ** BigInt(scale - a.scale)
  const rightDigits = b.digits * 10n ** BigInt(scale - b.scale)
  return leftDigits < rightDigits ? undefined : format({ digits: leftDigits - rightDigits, scale })
}
