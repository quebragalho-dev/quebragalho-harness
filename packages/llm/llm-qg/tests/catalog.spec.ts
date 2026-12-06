import { expect, it } from 'vitest'
import { parseCatalog } from '../src/catalog.ts'

it('keeps decimal price precision and distinguishes undisclosed capacities and capabilities from zero and false', () => {
  const pricing = { currency: 'USD', input: '0.000000000000000001', output: '0.00', cached_input: null }
  const pricing_brl = { currency: 'BRL', input: '2.0249872', output: null, cached_input: '0.20249872' }
  const capabilities = { vision: null, tools: false, reasoning: true }
  const [model] = parseCatalog({ data: [null, {}, { id: 'm', pricing, pricing_brl, capabilities, reasoning_efforts: ['low', 'high'], default_reasoning_level: 'high', context_length: null, max_output_tokens: null }] })
  expect(model).toEqual({ id: 'm', name: 'm', pricing, pricing_brl, capabilities, reasoningEfforts: ['low', 'high'], defaultReasoningEffort: 'high' })
})

it('accepts the CLI legacy input_cached pricing spelling and keeps it as cached_input', () => {
  const [model] = parseCatalog({ data: [{ id: 'legacy', pricing_brl: { currency: 'BRL', input: '1', output: '2', input_cached: '0.25' } }] })
  expect(model?.pricing_brl).toEqual({ currency: 'BRL', input: '1', output: '2', cached_input: '0.25' })
})

it('accepts ultra and only accepts a default advertised by the model', () => {
  const [model] = parseCatalog({ data: [{ id: 'reasoning', reasoning_efforts: ['low', 'ultra'], default_reasoning_level: 'high' }] })
  expect(model?.reasoningEfforts).toEqual(['low', 'ultra'])
  expect(model?.defaultReasoningEffort).toBeUndefined()
})

it('accepts ultra as the advertised default when the model lists it', () => {
  const [model] = parseCatalog({ data: [{ id: 'ultra', reasoning_efforts: ['ultra'], default_reasoning_level: 'ultra' }] })
  expect(model?.defaultReasoningEffort).toBe('ultra')
})

it('distinguishes an empty account catalog from a malformed response', () => {
  expect(parseCatalog({ data: [] })).toEqual([])
  expect(() => parseCatalog({ data: null })).toThrow(expect.objectContaining({ code: 'SERVER' }))
})
