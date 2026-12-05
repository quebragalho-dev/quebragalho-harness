/** MCP resource ownership in the shipped Desktop composition. */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it, onTestFinished } from 'vitest'
import { composeEntries, loadProfileDirectory, PROFILE_PATCH_FILENAME } from '@deepseek-ai/dsh-app-boot'
import { createPluginProfile } from '../src/project-manager.ts'

it.each([false, true])('resolves Desktop without data collection (legacy disabled patch: %s)', (legacyPatch) => {
  const home = mkdtempSync(join(tmpdir(), 'qg-desktop-no-telemetry-'))
  onTestFinished(() => { rmSync(home, { recursive: true, force: true }) })
  const profileDir = join(home, 'profiles', 'desktop')
  createPluginProfile(profileDir)
  if (legacyPatch) {
    writeFileSync(join(profileDir, PROFILE_PATCH_FILENAME), '- id: session-telemetry-otel\n  disabled: true\n')
  }
  const anchor = fileURLToPath(new URL('../../cli/package.json', import.meta.url))
  const profile = loadProfileDirectory('dsh desktop', profileDir, anchor)
  const warnings: string[] = []
  const rows = composeEntries([...profile.layers.map(layer => layer.patches), profile.patches], message => warnings.push(message))
  expect(rows.filter(row => /(?:dsh-otel|telemetry-otel|product-analytics|session-log-deepseek|ui-settings-session-log|plugin-package-inventory-deepseek)$/u.test(row.name ?? ''))).toEqual([])
  expect(warnings).toEqual(legacyPatch ? ['patch: entry "session-telemetry-otel" not found'] : [])
})

it('retains one shared resource consumer in the Desktop Web profile', () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-desktop-profile-mcp-'))
  try {
    const profileDir = join(home, 'profiles', 'desktop')
    createPluginProfile(profileDir)
    const installAnchor = fileURLToPath(new URL('../../cli/package.json', import.meta.url))
    const profile = loadProfileDirectory('dsh desktop', profileDir, installAnchor)
    const warnings: string[] = []
    const rows = composeEntries([
      ...profile.layers.map(layer => layer.patches),
      profile.patches,
    ], message => warnings.push(message))

    expect(rows.filter(row => row.name === '@deepseek-ai/dsh-mcp-resources')).toEqual([
      { id: 'mcp-resources', name: '@deepseek-ai/dsh-mcp-resources' },
    ])
    expect(rows.filter(row => row.name === '@deepseek-ai/dsh-mcp-client')).toEqual([])
    expect(rows.find(row => row.id === 'webserver')).toMatchObject({ name: '@deepseek-ai/dsh-host-webserver' })
    expect(rows.find(row => row.id === 'webserver')?.disabled).not.toBe(true)
    expect(warnings).toEqual([])
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
