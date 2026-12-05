/** English display fields shared by model-facing bundle catalogs. */
import type { BundleInfo } from './types.ts'

/**
 * Project the English catalog entry used by on-demand recommendation skills.
 * @param bundle - A bundle reported by the plugin manager.
 * @param desktop - use QG Code branding in official product prose.
 * @returns Its name, English display text or manifest fallbacks, and current selection.
 */
export function bundleCatalogEntry(
  bundle: BundleInfo, desktop = false,
): { name: string; title: string; description: string; enabled: boolean } {
  const title = bundle.meta?.title ?? bundle.name
  const description = bundle.meta?.description ?? bundle.description ?? ''
  const label = (text: string): string => desktop && bundle.official ? text.replace(/DeepSeek Harness|\bDSH\b/gu, 'QG Code') : text
  return {
    name: bundle.name,
    title: label(typeof title === 'string' ? title : title.en),
    description: label(typeof description === 'string' ? description : description.en),
    enabled: bundle.enabled,
  }
}
