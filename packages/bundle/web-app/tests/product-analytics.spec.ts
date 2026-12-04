/** The Web bundle does not add an analytics Host or Client plugin. */
import { fileURLToPath } from 'node:url'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { expect, it } from 'vitest'

it('leaves product analytics out of the Web bundle', () => {
  const file = fileURLToPath(new URL('../cordis.patch.yml', import.meta.url))
  const rows = composeEntries([loadOverlayPatches('web-app', file)])
  expect(rows.filter(row => /(?:product-telemetry-otel|product-analytics)$/u.test(row.name ?? ''))).toEqual([])
})
