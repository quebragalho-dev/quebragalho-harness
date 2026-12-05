// @vitest-environment jsdom
/** Desktop composition guard for every registered Client namespace and shipped language. */
import { afterEach, expect, vi } from 'vitest'
import { ok } from '@deepseek-ai/dsh-remote-mock'
import type { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/bundle-roster.ts'
import { qgAccount } from '../../ui-settings-account/src/client/locales/qg.ts'

const desktopRoster = bundleRoster(WEB_PROFILE_BUNDLES, undefined, { get: (name: string) => name === 'profileContext' ? { name: 'desktop' } : undefined })
const it = createClientTest({ roster: desktopRoster }, { allowInactiveEntries: true })
const LANGUAGES = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'] as const

const FORBIDDEN_BRAND = /DeepSeek Harness|\bDSH\b|\bdsh\b/iu

function assertNoBrandResidue(values: readonly string[]): void {
  const leaks = values.filter(value => FORBIDDEN_BRAND.test(value))
  if (leaks.length > 0) throw new Error(`Desktop brand residue: ${leaks.join(' | ')}`)
}

afterEach(() => { Reflect.deleteProperty(globalThis, 'dshDesktop') })

it('has no Desktop brand residue in resolved strings', async ({ start, mock }) => {
  mock.load({ unary: { 'settings/mutate': ok({ value: { ns: 'locale', schema: {}, value: {}, applies: 'live', secrets: [], revision: 1 } }) } })
  vi.stubGlobal('dshDesktop', { protocolVersion: 1 })
  const client = await start()
  const locale = client.ctx.get('locale') as LocaleRuntime
  const records = locale.getRegisteredDictionaries()
  const keysByNamespace = new Map<string, Set<string>>()
  for (const record of records) {
    const keys = keysByNamespace.get(record.namespace) ?? new Set<string>()
    for (const key of Object.keys(record.entries)) keys.add(key)
    keysByNamespace.set(record.namespace, keys)
  }
  const resolved: string[] = []
  for (const language of LANGUAGES) {
    locale.setLocale(language)
    for (const [namespace, keys] of keysByNamespace) {
      const translate = locale.bind(namespace)
      for (const key of keys) {
        const value = translate(key)
        resolved.push(`${language} ${namespace}.${key}: ${value}`)
      }
    }
  }
  expect(() => { assertNoBrandResidue(resolved) }).not.toThrow()
}, 15000)

it('guards every QG account locale value against upstream branding', () => {
  for (const [language, dictionary] of Object.entries(qgAccount)) {
    for (const [key, value] of Object.entries(dictionary)) {
      expect(value, `${language}.${key}`).not.toMatch(FORBIDDEN_BRAND)
    }
  }
})

it('rejects forbidden residues in injected dictionary values', () => {
  const injected = {
    productDescription: 'DeepSeek Harness is the product.',
    providerDescription: 'DeepSeek API uses DSH compatibility metadata.',
  }
  expect(() => { assertNoBrandResidue(Object.values(injected)) }).toThrow(/DeepSeek Harness.*DeepSeek API uses DSH/iu)
})
