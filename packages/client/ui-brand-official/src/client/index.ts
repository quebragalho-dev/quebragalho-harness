/** Profile-selected sidebar branding and the upstream home whale frame layer. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SyncedConfig } from '@deepseek-ai/dsh-client-config/types'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { PixelWhale } from './home-whale/PixelWhale.tsx'
import { OfficialBrandMark, OfficialBrandName } from './Brand.tsx'
import { QgBrandMark, QgBrandName } from './QgBrand.tsx'
import type { BrandConfig } from '../types.ts'

/** Required services: the UI slot registry, and `theme`, whose owner publishes the `useTheme` prop the whale reads. */
export const inject = ['slots', 'theme']

/**
 * Apply the branding selected by the Host at Client activation. QG does not mount the whale decoration.
 * @param ctx - Client root context.
 * @param config - Host-synced branding selection; absent values retain the upstream presentation.
 */
export function apply(ctx: ClientContext, config?: SyncedConfig<BrandConfig>): void {
  if (config?.brand.get() === 'qg') {
    ctx.slots.inject('sidebar.brand.mark', () =>
      ctx.slots.inject('sidebar.brand.name', function* () {
        yield ctx.slots.register({ name: 'sidebar.brand.mark' }, QgBrandMark)
        yield ctx.slots.register({ name: 'sidebar.brand.name', locale: 'sidebar' }, QgBrandName)
      }))
    return
  }
  ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
    name: 'conversation.hero.frame',
    id: 'pixel-whale',
  }, PixelWhale))
  if (process.env.DSH_CLIENT_BUILD_PROFILE !== 'official') return
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, OfficialBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name' }, OfficialBrandName)
    }))
}
