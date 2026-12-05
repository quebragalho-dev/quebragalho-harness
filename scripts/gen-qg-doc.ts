/** Generate the Desktop documentation skill and its preset overrides from the shipped Web sources. */
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseMarkdown, visitMarkdown } from './markdown.ts'

const PACKAGE = 'packages/preset/agent-preset'
const PATCH = 'apps/desktop-host/desktop.patch.yml'
const MARKER = '# Generated preset overrides (pnpm gen-qg-doc). The Loader replaces the whole config.\n'

/**
 * Change prose, leaving Markdown syntax, code, link destinations and technical identifiers untouched.
 * @param source - UTF-8 Markdown from the original skill.
 * @returns Markdown with the Desktop product name.
 */
export function brandProse(source: string): string {
  const chunks: string[] = []
  let offset = 0
  visitMarkdown(parseMarkdown(source), (node) => {
    if (node.type === 'link' && node.children.length === 1 && node.children[0]?.type === 'text' && node.children[0].value === node.url) return false
    if (node.type !== 'text') return
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) throw new Error('Missing Markdown source offsets')
    chunks.push(source.slice(offset, start), source.slice(start, end)
      .replace(/(?<![\w./\\-])(?:DeepSeek Harness(?: \(DSH\))?|DSH)(?![\w/\\-]|\.\w)/gu, 'QG Code'))
    offset = end
  })
  return chunks.join('') + source.slice(offset)
}

function files(root: string): string[] {
  if (!existsSync(root)) return []
  return globSync('**/*', { cwd: root }).filter(path => statSync(join(root, path)).isFile()).sort()
}

function desktopPreset(root: string, preset: string): string {
  const path = `packages/bundle/web-app/presets/${preset}.patch.yml`
  const source = readFileSync(join(root, path), 'utf8')
  const marker = `- insert:\n    - id: preset-${preset}\n`
  if (!source.includes(marker)) throw new Error(`Missing preset declaration in ${path}`)
  return source.slice(source.indexOf(marker) + '- insert:\n'.length).replace(/^    /gmu, '')
    .replaceAll("'skills')", "'desktop-skills')").replace('DeepSeek Harness itself.', 'QG Code itself.')
    .replace('# The dsh-doc skill', '# The qg-doc skill')
    // No web search provider ships on Desktop (DeepSeek search needs the
    // desktop-disabled credential service); an enabled tool without a
    // provider would stay visible only to fail at execution.
    .replace(
      "        name: '@deepseek-ai/dsh-tool-web'\n        config:\n          fetch: true",
      "        name: '@deepseek-ai/dsh-tool-web'\n        config:\n          fetch: true\n          search: false",
    )
}

/**
 * Write or check the generated files; in check mode name every stale path without writing.
 * @param root - repository root.
 * @param check - verify only.
 */
export function generateQGDoc(root: string, check: boolean): void {
  const source = join(root, PACKAGE, 'skills/dsh-doc')
  if (!existsSync(join(source, 'SKILL.md'))) throw new Error(`Missing skill: ${source}`)
  const target = join(root, PACKAGE, 'desktop-skills/qg-doc')
  const references = join(root, 'packages/extensions/creation-recommendations/references')
  const desktopReferences = join(references, 'desktop')
  const expected = new Map<string, Buffer>()
  for (const file of globSync('*.md', { cwd: references })) {
    expected.set(join(desktopReferences, file), Buffer.from(readFileSync(join(references, file), 'utf8').replaceAll('`dsh-doc`', '`qg-doc`')))
  }
  for (const path of files(source)) {
    const original = readFileSync(join(source, path))
    let content = original
    if (path.endsWith('.md')) {
      let prose = brandProse(original.toString('utf8'))
      if (path === join('references', 'plugin-development.md')) {
        const cli = 'With `dsh` on the PATH, `dsh --profile "$DSH_PROFILE" --dump-config` prints the composed profile.'
        if (!prose.includes(cli)) throw new Error(`Review Desktop profile inspection guidance in ${path}`)
        prose = prose.replace(cli, 'In QG Code, use `cordis_inspect` to inspect the running configuration and Plugins for installed bundles and their enabled state. Do not assume a `dsh` command is installed.')
      }
      content = Buffer.from(path === 'SKILL.md' ? prose.replace(/^---\nname: dsh-doc\n/u, '---\nname: qg-doc\n') : prose)
    }
    expected.set(join(target, path), content)
  }
  const patch = join(root, PATCH)
  const original = readFileSync(patch, 'utf8')
  const end = original.indexOf(MARKER)
  if (end < 0) throw new Error(`Missing generated preset marker in ${PATCH}`)
  expected.set(patch, Buffer.from(original.slice(0, end) + MARKER
    + ['standard', 'ptc', 'cordis'].map(preset => desktopPreset(root, preset)).join('\n')))

  const stale: string[] = []
  for (const [path, bytes] of expected) {
    if (existsSync(path) && readFileSync(path).equals(bytes)) continue
    stale.push(path)
    if (!check) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, bytes) }
  }
  for (const path of [target, desktopReferences].flatMap(dir => files(dir).map(file => join(dir, file)))) {
    if (expected.has(path)) continue
    stale.push(path)
    if (!check) rmSync(path)
  }
  if (check && stale.length) throw new Error(`Run pnpm gen-qg-doc; stale files:\n${stale.join('\n')}`)
}

if (import.meta.main) generateQGDoc(resolve(import.meta.dirname, '..'), process.argv.includes('--check'))
