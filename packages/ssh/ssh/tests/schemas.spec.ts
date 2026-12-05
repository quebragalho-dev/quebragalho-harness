/** Remote filesystem schema compatibility: newer helpers report `nlink`, older ones omit it. */
import { describe, expect, it } from 'vitest'
import { infoSchema, pathInfoSchema } from '../src/schemas.ts'

describe('SSH filesystem metadata schemas', () => {
  it('accepts metadata with and without the optional link count', () => {
    const base = { version: 'v1', type: 'file', size: 3 }
    expect(infoSchema.parse(base)).toEqual(base)
    expect(infoSchema.parse({ ...base, nlink: 1 })).toEqual({ ...base, nlink: 1 })
    expect(pathInfoSchema.parse({ version: 'v1', type: 'symlink' })).toEqual({ version: 'v1', type: 'symlink' })
  })

  it('still rejects unknown metadata keys and malformed counts', () => {
    expect(() => infoSchema.parse({ version: 'v1', type: 'file', unknown: true })).toThrow()
    expect(() => infoSchema.parse({ version: 'v1', type: 'file', nlink: -1 })).toThrow()
    expect(() => infoSchema.parse({ version: 'v1', type: 'file', nlink: 1.5 })).toThrow()
  })
})
