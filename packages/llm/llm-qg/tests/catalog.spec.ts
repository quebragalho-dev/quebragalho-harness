import { expect, it } from 'vitest'
import { parseCatalog } from '../src/catalog.ts'

it('keeps decimal price precision and distinguishes undisclosed capacities and capabilities from zero and false', () => {
  const pricing = { currency: 'USD', input: '0.000000000000000001', output: '0.00', cached_input: null }
  const pricing_brl = { currency: 'BRL', input: '2.0249872', output: null, cached_input: '0.20249872' }
  const capabilities = { vision: null, tools: false, reasoning: true }
  const [model] = parseCatalog({ data: [null, {}, { id: 'm', pricing, pricing_brl, capabilities, context_length: null, max_output_tokens: null }] })
  expect(model).toEqual({ id: 'm', name: 'm', pricing, pricing_brl, capabilities })
})

it('distinguishes an empty account catalog from a malformed response', () => {
  expect(parseCatalog({ data: [] })).toEqual([])
  expect(() => parseCatalog({ data: null })).toThrow(expect.objectContaining({ code: 'SERVER' }))
})
