/** Host configuration for browser branding. */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type { BrandConfig } from './types.ts'

/** Brand selection synchronized to the browser. */
export type Config = BrandConfig

/** Validated browser branding selection. */
export const Config = z.object({
  brand: z.union(['original', 'qg']).default('original').volatile(),
})

/** Register the browser-only plugin.
 * @param _ctx - Host context.
 * @param _config - Validated branding selection.
 */
export function apply(_ctx: Context, _config: Config): void {}
