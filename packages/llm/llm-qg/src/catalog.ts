/** Model metadata disclosed by the QG account catalog. */
import { LlmError, type LlmDiscoveredModel } from '@deepseek-ai/dsh-llm'

const REASONING_EFFORTS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const
type QgReasoningEffort = typeof REASONING_EFFORTS[number]

// Keep aligned with CLI/internal/modelregistry/catalog.go: DefaultModelEntries,
// decorateModelDepth, reasoningEffortsForModelName, and EffectiveReasoningEffort.
const CLI_STATIC_REASONING_EFFORTS: Readonly<Record<string, readonly QgReasoningEffort[]>> = {
  'glm-5.2': ['minimal', 'low', 'medium', 'high'],
  'gpt-6-luna': ['minimal', 'low', 'medium', 'high'],
}
const CAPABILITY_REASONING_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const satisfies readonly QgReasoningEffort[]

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

function cliModelName(modelId: string): string {
  let name = modelId.trim().toLowerCase()
  const colon = name.indexOf(':')
  if (colon >= 0) name = name.slice(colon + 1)
  const slash = name.lastIndexOf('/')
  return slash >= 0 ? name.slice(slash + 1) : name
}

function isOSeriesModelName(name: string): boolean {
  return ['o1', 'o3', 'o4'].some(prefix => name === prefix || name.startsWith(`${prefix}-`) || name.startsWith(`${prefix}mini`))
}

function cliFallbackReasoningEfforts(modelId: string): readonly QgReasoningEffort[] {
  const name = cliModelName(modelId)
  const staticEfforts = CLI_STATIC_REASONING_EFFORTS[name]
  if (staticEfforts !== undefined) return staticEfforts
  if (name.startsWith('gpt-5') || name.startsWith('gpt5')) return ['minimal', 'low', 'medium', 'high']
  if (name.includes('codex') || isOSeriesModelName(name)) return ['low', 'medium', 'high']
  if (name.startsWith('hy3') || name.includes('hunyuan')) return ['low', 'medium', 'high']
  if (name.includes('deepseek')) return ['low', 'high', 'max']
  return []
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
  defaultReasoningEffort?: QgReasoningEffort | 'off'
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
    const announcedEfforts = reasoningEfforts([
      ...(array(row.reasoning_efforts) ? row.reasoning_efforts : []),
      ...(array(row.supported_reasoning_levels) ? row.supported_reasoning_levels : []),
    ])
    const cliEfforts = announcedEfforts.length > 0 || caps.reasoning === false ? [] : cliFallbackReasoningEfforts(row.id)
    const capabilityFallback = announcedEfforts.length === 0 && cliEfforts.length === 0 && caps.reasoning === true
    const efforts = announcedEfforts.length > 0
      ? announcedEfforts
      : cliEfforts.length > 0 ? cliEfforts : capabilityFallback ? CAPABILITY_REASONING_EFFORTS : []
    const defaultEffort = efforts.length > 0 ? 'off' : undefined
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
