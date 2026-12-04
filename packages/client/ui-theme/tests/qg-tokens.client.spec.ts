/** Fixed QG palette and geometry used by settings, shortcuts, and sidebars. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { parseRules } from './stylesheet-scan.ts'

function declarations(file: string, selector: string): Map<string, string> {
  const css = readFileSync(fileURLToPath(new URL(`../src/styles/${file}`, import.meta.url)), 'utf8')
  return new Map(parseRules(css).filter(rule => rule.selectors.includes(selector)).flatMap(rule => rule.declarations))
}

function resolved(tokens: Map<string, string>, name: string): string | undefined {
  const value = tokens.get(name)
  const reference = value?.match(/^var\((--[\w-]+)\)$/u)?.[1]
  return reference === undefined ? value : resolved(tokens, reference)
}

it('pins QG light and dark text and background values', () => {
  const light = declarations('design-platform.css', 'body')
  const dark = new Map([...light, ...declarations('design-platform.css', 'body[data-ds-dark-theme]')])
  const names = ['--dsw-alias-bg-base', '--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary']
  expect(names.map(name => resolved(light, name))).toEqual(['#fafafa', 'rgb(15, 17, 21)', '#525252', '#6f6f6f'])
  expect(names.map(name => resolved(dark, name))).toEqual(['#0a0a0a', '#fafafa', '#a3a3a3', '#8a8a8a'])
})

it('pins the radii used by sidebar and settings controls', () => {
  const tokens = declarations('base.css', ':root')
  const names = ['--dsw-radius-sm', '--dsw-radius-md', '--dsw-radius-xl', '--dsw-radius-panel']
  expect(names.map(name => resolved(tokens, name))).toEqual(['10px', '12px', '16px', '22px'])
})
