import { expect, it } from 'vitest'
import { parseCatalog } from '../src/catalog.ts'

it('keeps decimal price precision and distinguishes undisclosed capacities and capabilities from zero and false', () => {
  const pricing = { currency: 'USD', input: '0.000000000000000001', output: '0.00', cached_input: null }
  const pricing_brl = { currency: 'BRL', input: '2.0249872', output: null, cached_input: '0.20249872' }
  const capabilities = { vision: null, tools: false, reasoning: true }
  const [model] = parseCatalog({ data: [null, {}, { id: 'm', pricing, pricing_brl, capabilities, reasoning_efforts: ['low', 'high'], default_reasoning_level: 'high', context_length: null, max_output_tokens: null }] })
  expect(model).toEqual({ id: 'm', name: 'm', pricing, pricing_brl, capabilities, reasoningEfforts: ['low', 'high'], defaultReasoningEffort: 'off' })
})

it('accepts the CLI legacy input_cached pricing spelling and keeps it as cached_input', () => {
  const [model] = parseCatalog({ data: [{ id: 'legacy', pricing_brl: { currency: 'BRL', input: '1', output: '2', input_cached: '0.25' } }] })
  expect(model?.pricing_brl).toEqual({ currency: 'BRL', input: '1', output: '2', cached_input: '0.25' })
})

it('ignores an advertised default and uses automatic mode', () => {
  const [model] = parseCatalog({ data: [{ id: 'reasoning', reasoning_efforts: ['low', 'ultra'], default_reasoning_level: 'high' }] })
  expect(model?.reasoningEfforts).toEqual(['low', 'ultra'])
  expect(model?.defaultReasoningEffort).toBe('off')
})

it('uses the announced reasoning levels instead of the CLI fallback', () => {
  const [model] = parseCatalog({ data: [{ id: 'glm-5.2', reasoning_efforts: ['high'] }] })
  expect(model?.reasoningEfforts).toEqual(['high'])
  expect(model?.defaultReasoningEffort).toBe('off')
})

it('matches the CLI reasoning fallback and default for known model names', () => {
  const [glm, deepseek, gpt5, codex, oSeries, hy3, hunyuan, opus, muse, nonReasoning] = parseCatalog({ data: [
    { id: 'glm-5.2' }, { id: 'deepseek-v4-pro' }, { id: 'gpt-5.5' }, { id: 'codex-mini' },
    { id: 'o3-mini' }, { id: 'hy3' }, { id: 'hunyuan-t1' }, { id: 'claude-opus-5.5', capabilities: { reasoning: true } },
    { id: 'muse-spark-1.3-contributor', capabilities: { reasoning: true } }, { id: 'plain', capabilities: { reasoning: false } },
  ] })
  expect(glm?.reasoningEfforts).toEqual(['minimal', 'low', 'medium', 'high'])
  expect(glm?.defaultReasoningEffort).toBe('off')
  expect(deepseek?.reasoningEfforts).toEqual(['low', 'high', 'max'])
  expect(deepseek?.defaultReasoningEffort).toBe('off')
  expect(gpt5?.reasoningEfforts).toEqual(['minimal', 'low', 'medium', 'high'])
  expect(codex?.reasoningEfforts).toEqual(['low', 'medium', 'high'])
  expect(oSeries?.reasoningEfforts).toEqual(['low', 'medium', 'high'])
  expect(hy3?.reasoningEfforts).toEqual(['low', 'medium', 'high'])
  expect(hunyuan?.reasoningEfforts).toEqual(['low', 'medium', 'high'])
  expect(opus?.reasoningEfforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
  expect(opus?.defaultReasoningEffort).toBe('off')
  expect(muse?.reasoningEfforts).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
  expect(muse?.defaultReasoningEffort).toBe('off')
  expect(nonReasoning?.reasoningEfforts).toBeUndefined()
  expect(nonReasoning?.defaultReasoningEffort).toBeUndefined()
})

it('lets explicit false reasoning disable CLI levels by model name', () => {
  const [deepseek, glm] = parseCatalog({ data: [
    { id: 'deepseek-v4-pro', capabilities: { reasoning: false } },
    { id: 'glm-5.2', capabilities: { reasoning: false } },
  ] })
  expect(deepseek?.reasoningEfforts).toBeUndefined()
  expect(glm?.reasoningEfforts).toBeUndefined()
})

it('uses automatic mode against fallback levels', () => {
  const [model] = parseCatalog({ data: [{ id: 'deepseek-v4-pro', default_reasoning_level: 'high' }] })
  expect(model?.reasoningEfforts).toEqual(['low', 'high', 'max'])
  expect(model?.defaultReasoningEffort).toBe('off')
})

it('ignores an invalid fallback default in automatic mode', () => {
  const [model] = parseCatalog({ data: [{ id: 'deepseek-v4-pro', default_reasoning_level: 'xhigh' }] })
  expect(model?.defaultReasoningEffort).toBe('off')
})

it('falls back with automatic mode when an announced reasoning list is empty', () => {
  const [model] = parseCatalog({ data: [{ id: 'gpt-6-luna', reasoning_efforts: [] }] })
  expect(model?.reasoningEfforts).toEqual(['minimal', 'low', 'medium', 'high'])
  expect(model?.defaultReasoningEffort).toBe('off')
})

it('keeps automatic mode when the catalog advertises a default', () => {
  const [model] = parseCatalog({ data: [{ id: 'ultra', reasoning_efforts: ['ultra'], default_reasoning_level: 'ultra' }] })
  expect(model?.defaultReasoningEffort).toBe('off')
})

it('distinguishes an empty account catalog from a malformed response', () => {
  expect(parseCatalog({ data: [] })).toEqual([])
  expect(() => parseCatalog({ data: null })).toThrow(expect.objectContaining({ code: 'SERVER' }))
})
