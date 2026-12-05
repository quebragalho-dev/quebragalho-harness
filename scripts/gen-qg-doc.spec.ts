import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { brandProse, generateQGDoc } from './gen-qg-doc.ts'

it('brands prose but preserves commands, paths, URLs, expressions and example code', () => {
  const technical = '@deepseek-ai/dsh-x at apps/DSH/index.ts; run `dsh --profile "$DSH_PROFILE"`. See [docs](https://example.org/DSH), engines.dsh, dsh.client and __DSH_BOOT__.'
  const example = '\n\n```yaml\nname: DSH\n```\n'
  expect(brandProse(`DeepSeek Harness (DSH) docs: extend DSH with ${technical}${example}`))
    .toBe(`QG Code docs: extend QG Code with ${technical}${example}`)
})

it('reports the stale reference without overwriting it in check mode', () => {
  const root = mkdtempSync(join(tmpdir(), 'qg-doc-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  for (const path of ['packages/preset/agent-preset/skills', 'packages/bundle/web-app/presets', 'packages/extensions/creation-recommendations/references', 'apps/desktop-host/desktop.patch.yml']) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    cpSync(resolve(import.meta.dirname, '..', path), join(root, path), { recursive: true })
  }
  generateQGDoc(root, false)
  generateQGDoc(root, true)
  const file = join(root, 'packages/preset/agent-preset/desktop-skills/qg-doc/references/packages.md')
  writeFileSync(file, 'stale')
  expect(() => { generateQGDoc(root, true) }).toThrow(file)
  expect(readFileSync(file, 'utf8')).toBe('stale')
})
