import { expect, it } from 'vitest'
import { Config } from '../src/config.ts'

it.each([
  'http://api.example/v1', 'http://localhost.example/v1', 'https://user:password@api.example/v1',
  'https://api.example/v1?key=value', 'https://api.example/v1#fragment',
  'https://api.example/v1?', 'https://api.example/v1#', 'file:///v1', '/v1',
])('rejects unsafe API roots at configuration load (%#)', (baseURL) => {
  expect(() => Config({ baseURL })).toThrow(expect.objectContaining({ code: 'INVALID_CONFIG' }))
})

it.each([
  'https://api.quebragalho.dev/v1', 'http://127.0.0.1:8080/v1', 'http://[::1]:8080/v1', 'http://localhost:8080/v1',
])('accepts HTTPS or an HTTP loopback API root (%#)', (baseURL) => {
  expect(Config({ baseURL }).baseURL.get()).toBe(baseURL)
})
