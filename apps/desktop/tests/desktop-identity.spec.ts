/** Public packaging metadata and the Desktop activation link. */

import { expect, it } from 'vitest'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { readInstallerLocales } from '../scripts/installer-locales.mjs'
import { parseDesktopLink } from '../src/protocol-link.ts'

it('packages QG Desktop with its own app ID, activation scheme, and artifact name', () => {
  const config = createElectronBuilderConfig({
    DSH_DESKTOP_UNSIGNED: '1',
    DSH_DESKTOP_APP_ID: 'dev.quebragalho.desktop',
  }, 'darwin', 'arm64')
  expect.soft(config.appId).toBe('dev.quebragalho.desktop')
  expect.soft(config.productName).toBe('QG Desktop')
  expect.soft(config.protocols).toEqual([{ name: 'QG Desktop', schemes: ['qg-desktop'] }])
  expect.soft(config.artifactName).toMatch(/^qg-desktop-/u)
  expect.soft(config.mac.extendInfo.NSMicrophoneUsageDescription)
    .toBe('O QG Desktop usa o microfone para transcrever sua fala em rascunhos de mensagem.')
  expect(JSON.stringify(config)).not.toContain('DeepSeek Harness')
})

it('uses the QG Desktop name in every installer locale', () => {
  for (const { id, strings } of readInstallerLocales()) {
    expect.soft(strings.INSTALLER_LAUNCH_FAILED, id).toContain('QG Desktop')
    expect.soft(JSON.stringify(strings), id).not.toContain('DeepSeek Harness')
  }
})

it('accepts the payload-free QG Desktop activation link with or without a trailing slash', () => {
  expect(parseDesktopLink('qg-desktop://open')).toEqual({ kind: 'open' })
  expect(parseDesktopLink('qg-desktop://open/')).toEqual({ kind: 'open' })
  for (const url of ['dsh://open', 'qg-desktop://open/x', 'qg-desktop://outra', 'https://x', 'qg-desktop://open?x=1', 'qg-desktop://open#x']) {
    expect(parseDesktopLink(url), url).toBeUndefined()
  }
})
