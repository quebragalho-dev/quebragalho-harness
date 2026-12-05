/** QG occupants for the sidebar branding slots. */
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './QgBrand.module.css'

/** @param props - Requested mark size. @returns QG mark. */
export function QgBrandMark({ size }: SidebarBrandMarkOwnerProps) {
  return <span className={css.mark} style={{ width: size, height: size }} />
}

/** @param props - Sidebar locale. @returns QG product name. */
export function QgBrandName({ t }: PropsRuntime<'sidebar.brand.name'> & PropsLocale<'sidebar'>) {
  return <span>{t('brand.name')}</span>
}
