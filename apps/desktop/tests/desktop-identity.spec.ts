/** Public packaging metadata and the Desktop activation link. */

import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { readInstallerLocales } from '../scripts/installer-locales.mjs'
import { parseDesktopLink } from '../src/protocol-link.ts'

it('packages QG Code with its own app ID, activation scheme, and artifact name', () => {
  const config = createElectronBuilderConfig({
    DSH_DESKTOP_UNSIGNED: '1',
    DSH_DESKTOP_APP_ID: 'dev.quebragalho.code',
  }, 'darwin', 'arm64')
  expect.soft(config.appId).toBe('dev.quebragalho.code')
  expect.soft(config.productName).toBe('QG Code')
  expect.soft(config.protocols).toEqual([{ name: 'QG Code', schemes: ['qg-code'] }])
  expect.soft(config.artifactName).toMatch(/^qg-code-/u)
  expect.soft(config.mac.extendInfo.NSMicrophoneUsageDescription)
    .toBe('O QG Code usa o microfone para transcrever sua fala em rascunhos de mensagem.')
  expect(JSON.stringify(config)).not.toContain('DeepSeek Harness')
})

it('configures the signed preview for a single QG Code DMG without update services', () => {
  const config = createElectronBuilderConfig({
    DSH_DESKTOP_MACOS_PREVIEW: '1',
    DSH_DESKTOP_APP_ID: 'dev.quebragalho.code',
    DSH_DESKTOP_MACOS_SIGNING_IDENTITY: 'Example Company (TEAMID1234)',
    DSH_DESKTOP_MACOS_TEAM_ID: 'TEAMID1234',
    APPLE_KEYCHAIN_PROFILE: 'fixture-profile',
    DOWNLOAD_TEST_ORIGIN: 'https://updates.example.com',
    DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://policy.example.com',
  }, 'darwin', 'arm64')
  expect(config.productName).toBe('QG Code')
  expect(config.artifactName).toBe('qg-code-${version}-${os}-${arch}-preview.${ext}')
  expect(config.mac).toMatchObject({ notarize: true, forceCodeSigning: true, target: ['dmg'] })
  expect(config.publish).toBeNull()
  expect(config.extraMetadata).not.toHaveProperty('dshMandatoryUpdatePolicy')
})

it('ships the QG Code product name in the manifest Electron reads at startup', async () => {
  // Use the builder's manifest writer rather than assuming config.productName reaches app.asar.
  const { createTransformer } = createRequire(import.meta.url)('app-builder-lib/out/fileTransformer.js') as {
    createTransformer: (root: string, config: object, extraMetadata: object) =>
    (path: string) => Promise<string | undefined> | null
  }
  const appRoot = fileURLToPath(new URL('..', import.meta.url))
  const config = createElectronBuilderConfig({ DSH_DESKTOP_UNSIGNED: '1', DSH_DESKTOP_APP_ID: 'dev.quebragalho.code' }, 'darwin', 'arm64')
  const manifest = await createTransformer(appRoot, config, config.extraMetadata)(join(appRoot, 'package.json'))
  expect(manifest).toBeDefined()
  expect(JSON.parse(manifest!)).toMatchObject({ name: '@deepseek-ai/dsh-desktop', productName: 'QG Code' })
})

it('uses the QG Code name in every installer locale', () => {
  for (const { id, strings } of readInstallerLocales()) {
    expect.soft(strings.INSTALLER_LAUNCH_FAILED, id).toContain('QG Code')
    expect.soft(JSON.stringify(strings), id).not.toContain('DeepSeek Harness')
  }
})

it('accepts the payload-free QG Code activation link with or without a trailing slash', () => {
  expect(parseDesktopLink('qg-code://open')).toEqual({ kind: 'open' })
  expect(parseDesktopLink('qg-code://open/')).toEqual({ kind: 'open' })
  for (const url of ['dsh://open', 'qg-code://open/x', 'qg-code://outra', 'https://x', 'qg-code://open?x=1', 'qg-code://open#x']) {
    expect(parseDesktopLink(url), url).toBeUndefined()
  }
})
