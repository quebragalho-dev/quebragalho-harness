/** Desktop-only copy overlay. Web and CLI keep the dictionaries registered by each package. */

import { de, en, es, fr, ja, pt, ru, zh } from '../locales/desktop.ts'

type DesktopLocale = 'de' | 'en' | 'es' | 'fr' | 'ja' | 'pt' | 'ru' | 'zh'
const OVERLAYS: Record<DesktopLocale, Readonly<Record<string, string>>> = { de, en, es, fr, ja, pt, ru, zh }

function desktopLocale(locale: string): DesktopLocale | undefined {
  return locale in OVERLAYS ? locale as DesktopLocale : undefined
}

/**
 * Apply the Desktop product vocabulary without changing shared dictionaries.
 * @param namespace - Registered locale namespace.
 * @param locale - Candidate locale from the active fallback chain.
 * @param key - Locale key being resolved.
 * @param text - Shared dictionary text.
 * @returns Desktop text or the shared text.
 */
export function desktopLocaleText(namespace: string, locale: string, key: string, text: string): string {
  if (!('dshDesktop' in globalThis)) return text
  const id = desktopLocale(locale)
  if (id === undefined) return text
  const overlay = OVERLAYS[id][`${namespace}.${key}`]
  if (overlay !== undefined) return overlay
  const brand = OVERLAYS[id]['common.brand.localBuild']
  if (brand === undefined) throw new Error(`desktop locale overlay missing common brand for ${id}`)
  return text.replaceAll('DeepSeek Harness', brand).replaceAll('Harness', brand).replaceAll('DSH', brand)
    .replaceAll('dsh-doc', 'documentation')
    .replaceAll('dsh plugin', 'the terminal')
}
