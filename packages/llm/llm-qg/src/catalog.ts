/** Model metadata disclosed by the QG account catalog. */
import { LlmError, type LlmDiscoveredModel } from '@deepseek-ai/dsh-llm'

const REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const
type QgReasoningEffort = typeof REASONING_EFFORTS[number]

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function array(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function capacity(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined
}

function flag(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function decimal(value: unknown): string | null {
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/u.test(value) ? value : null
}

function reasoningEfforts(value: unknown): readonly QgReasoningEffort[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry: unknown): QgReasoningEffort[] => {
    const raw = typeof entry === 'string' ? entry : object(entry) && typeof entry.effort === 'string' ? entry.effort : undefined
    if (raw === undefined) return []
    const normalized = raw.trim().toLowerCase()
    return (REASONING_EFFORTS as readonly string[]).includes(normalized)
      ? [normalized as QgReasoningEffort]
      : []
  }).filter((entry, index, values) => values.indexOf(entry) === index)
}

function pricing(value: unknown) {
  if (!object(value)) return null
  return {
    currency: typeof value.currency === 'string' ? value.currency : null,
    input: decimal(value.input), output: decimal(value.output),
    cached_input: decimal(value.cached_input) ?? decimal(value.input_cached),
  }
}

/** Known QG listing fields; null prices and capabilities are undisclosed, not zero or false. */
export interface QgCatalogEntry extends LlmDiscoveredModel {
  name: string
  pricing: ReturnType<typeof pricing>
  pricing_brl: ReturnType<typeof pricing>
  capabilities: { vision: boolean | null; tools: boolean | null; reasoning: boolean | null }
  reasoningEfforts?: readonly QgReasoningEffort[]
  defaultReasoningEffort?: QgReasoningEffort
}

/**
 * Parse the extensible QG model listing without converting prices to floating point.
 * @param body - decoded catalog response.
 * @returns identified models in account catalog order.
 */
export function parseCatalog(body: unknown): readonly QgCatalogEntry[] {
  if (!object(body) || !Array.isArray(body.data)) throw new LlmError('Invalid Quebra-Galho model catalog.', 'SERVER')
  return body.data.flatMap((row: unknown): QgCatalogEntry[] => {
    if (!object(row) || typeof row.id !== 'string' || !row.id) return []
    const caps = object(row.capabilities) ? row.capabilities : {}
    const vision = flag(caps.vision)
    const contextWindow = capacity(row.context_length)
    const maxTokens = capacity(row.max_output_tokens)
    const efforts = reasoningEfforts([
      ...(array(row.reasoning_efforts) ? row.reasoning_efforts : []),
      ...(array(row.supported_reasoning_levels) ? row.supported_reasoning_levels : []),
    ])
    const defaultEffort = typeof row.default_reasoning_level === 'string'
      && efforts.includes(row.default_reasoning_level.trim().toLowerCase() as QgReasoningEffort)
      ? row.default_reasoning_level.trim().toLowerCase() as QgReasoningEffort
      : undefined
    return [{
      id: row.id, name: typeof row.display_name === 'string' && row.display_name ? row.display_name : row.id,
      pricing: pricing(row.pricing), pricing_brl: pricing(row.pricing_brl),
      capabilities: { vision, tools: flag(caps.tools), reasoning: flag(caps.reasoning) },
      ...efforts.length === 0 ? {} : { reasoningEfforts: efforts },
      ...defaultEffort === undefined ? {} : { defaultReasoningEffort: defaultEffort },
      ...contextWindow === undefined ? {} : { contextWindow }, ...maxTokens === undefined ? {} : { maxTokens },
      ...vision === null ? {} : { inputModalities: vision ? ['text', 'image'] : ['text'] },
    }]
  })
}
