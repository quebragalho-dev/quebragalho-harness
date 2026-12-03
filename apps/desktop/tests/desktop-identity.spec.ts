/** Public packaging metadata and the Desktop activation link. */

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
