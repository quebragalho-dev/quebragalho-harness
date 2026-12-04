/** macOS sidebar uses the theme's opaque surface in every window state. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('../src/client/AppFrame.module.css', import.meta.url)), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ' ')

it('paints the macOS sidebar without a translucent wash', () => {
  expect(css).not.toContain('--dsh-sidebar-fullscreen-fill')
  expect(css).not.toContain('--dsw-specific-sidebar-tint')
  expect(css).toContain('background: var(--dsw-specific-sidebar-fill);')
  expect(css).toContain('border-left: 1px solid var(--dsw-alias-border-l3);')
  expect(css).toContain('border-left-color: var(--dsw-static-qg-divider);')
})
