/**
 * Default-folder General Settings row (figma TBD — Vitral owns the final
 * visuals in qg/fase-3-visual): current folder, native-chooser switch, and
 * restore-personal-folder. Registered by this package — the workspace
 * feature owns its settings surface.
 */
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DefaultDirectoryController } from './default-directory-store.ts'
import css from './DefaultDirectoryRow.module.css'

/** Registrant-owned dependencies of {@link DefaultDirectoryRow}. */
export interface DefaultDirectoryRowInjected {
  /** Switching state owner. */
  controller: DefaultDirectoryController
  hooks: {
    /** Controller snapshot bound by the UI renderer as useSnapshot. */
    snapshot: DefaultDirectoryController['store']
  }
}

/** General-section item share, localized copy, and the registrant's state face. */
export type DefaultDirectoryRowProps =
  PropsRuntime<'settings.general.item'> & PropsLocale<'workspace'> & InjectFace<DefaultDirectoryRowInjected>

/**
 * Render the default-folder row: the effective directory, the switch and
 * restore actions, and one localized failure at a time.
 * @param props - item share, localized copy, and injected controller.
 * @returns the General Settings row.
 */
export function DefaultDirectoryRow({ controller, useSnapshot, t }: DefaultDirectoryRowProps): ReactNode {
  const state = useSnapshot(snapshot => snapshot)

  useEffect(() => {
    void controller.load()
  }, [controller])

  return (
    <div className={css.row}>
      <div className={css.rowText}>
        <div className={css.title}>{t('defaultDirectory.title')}</div>
        {state.status === 'ready'
          ? <div className={css.description}>{t('defaultDirectory.current', { path: state.path })}</div>
          : null}
        <div className={css.description}>{t('defaultDirectory.note')}</div>
        {state.error === null ? null : <div className={css.error} role="alert">{t(state.error)}</div>}
      </div>
      <div className={css.actions}>
        <Button
          variant="outline"
          size="sm"
          disabled={state.status !== 'ready' || state.busy}
          onClick={() => { void controller.choose() }}
        >
          {t('defaultDirectory.choose')}
        </Button>
        {state.userOverridden ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={state.status !== 'ready' || state.busy}
            onClick={() => { void controller.restore() }}
          >
            {t('defaultDirectory.restore')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}
