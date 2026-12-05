/** The real device plugin claims its credential key in the authorization registry. */
import { Context } from '@deepseek-ai/cordis'
import AuthorizationService from '@deepseek-ai/dsh-authorization'
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local'
import { expect, it, onTestFinished } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as DeviceLogin from '../src/qg-device-login.ts'
import { qgCredentialVault } from '../src/qg-vault.ts'

it('refuses a second trusted flow for the Desktop QG key', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'qg-device-registry-'))
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await rm(dir, { recursive: true, force: true })
  })
  LocalCredentialProvider.provideVault(ctx, qgCredentialVault)
  await ctx.plugin(LocalCredentialProvider, { path: join(dir, 'credentials.yml'), watch: false })
  await ctx.plugin(AuthorizationService)
  await ctx.plugin(DeviceLogin, {})
  expect(() => ctx.authorization.registerFlow({
    key: qgCredentialVault.key, label: 'Duplicate', methods: [{ id: 'duplicate', label: 'Duplicate' }],
    run: () => Promise.resolve(),
  })).toThrow(expect.objectContaining({ code: 'DUPLICATE_FLOW' }))
  expect(ctx.authorization.describe(qgCredentialVault.key)?.methods.map(method => method.id)).toEqual(['device'])
})
