import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { signMacOSRuntimeCode } from '../scripts/verify-macos-signature.mjs'
import { packagingErrorDetails } from '../scripts/packaging-step.mjs'

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  spawn: vi.fn(() => {
    const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough() })
    queueMicrotask(() => {
      child.stderr.write('timestamp failure secret-sentinel')
      child.stderr.end()
      child.stdout.end()
      child.emit('close', 1, null)
    })
    return child
  }),
}))

afterEach(() => { vi.unstubAllEnvs() })

it('reports the failed codesign command and stderr without exposing signing values', async () => {
  vi.stubEnv('CSC_KEYCHAIN', '/tmp/secret-keychain')
  const error = await signMacOSRuntimeCode('/runtime/test.node', 'test.identifier', {
    signingIdentity: 'private-identity', teamId: 'TEAMID1234',
  }, '/tmp/entitlements.plist').catch((failure: unknown) => failure)
  const details = packagingErrorDetails(error, ['secret-sentinel', 'private-identity', '/tmp/secret-keychain'])
  expect(details).toContain('/usr/bin/codesign')
  expect(details).toContain('--timestamp')
  expect(details).toContain('--entitlements')
  expect(details).toContain('/runtime/test.node')
  expect(details).toContain('timestamp failure')
  expect(details).not.toContain('secret-sentinel')
  expect(details).not.toContain('private-identity')
  expect(details).not.toContain('/tmp/secret-keychain')
})
