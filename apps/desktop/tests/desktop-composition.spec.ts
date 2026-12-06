/** Desktop's application patch keeps packaged composition on the QG presentation and home workspace. */

import { readFileSync } from 'node:fs'
import { parseEntryYaml } from '@deepseek-ai/cordis-plugin-include'
import { expect, it } from 'vitest'

type DesktopPatchEntry = { readonly id?: string; readonly config?: unknown }

function isDesktopPatchEntry(value: unknown): value is DesktopPatchEntry {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && (!('id' in value) || value.id === undefined || typeof value.id === 'string')
}

it('overrides generic Web presentation defaults for the packaged Desktop surface', () => {
  const patches = parseEntryYaml(readFileSync(new URL('../../desktop-host/desktop.patch.yml', import.meta.url), 'utf8'))
  if (!Array.isArray(patches)) throw new TypeError('Desktop patch must be an entry list')
  const rows = patches.filter(isDesktopPatchEntry)
  expect(rows.find(row => row.id === 'ui-brand-official')?.config).toEqual({ brand: 'qg' })
  expect(rows.find(row => row.id === 'workspace-controller')?.config).toEqual({ defaultWorkspaceLocation: 'home' })
  expect(rows.find(row => row.id === 'ui-chat')?.config).toMatchObject({ runningIndicator: 'think' })
  expect(rows.find(row => row.id === 'ui-trajectory')).toMatchObject({ disabled: true })
})
