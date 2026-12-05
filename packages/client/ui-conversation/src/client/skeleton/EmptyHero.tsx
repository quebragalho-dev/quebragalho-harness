// The composer remains in ConversationRoot so switching out of the blank-draft
// phase does not remount its editor.

import type { ReactNode, Ref } from 'react'
import {
  IconChevronDownOutlineRegular, IconFolderCloseRegular, IconFolderOpenRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { workspaceTitleOf } from '@deepseek-ai/dsh-util-workspace-path'
import type { ConversationContentProps } from '../contract/slots.ts'
import css from './HeroShell.module.css'

type HeroTranslate = ConversationContentProps['t']

/**
 * Derive the workspace chip label; separator-only paths echo the raw cwd.
 * @param cwd - workspace directory path.
 * @returns chip label.
 */
export function workspaceLabel(cwd: string): string {
  const base = workspaceTitleOf(cwd)
  return base !== '' ? base : cwd
}

/**
 * Render the workspace selector in the empty conversation.
 * @param props - selector label, menu state, callback and translations.
 * @returns the workspace button.
 */
export function WorkspaceChip({ buttonRef, label, menuOpen = false, onClick, t }: {
  buttonRef?: Ref<HTMLButtonElement>
  label?: string | undefined
  menuOpen?: boolean
  onClick?: () => void
  t: HeroTranslate
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={css.workspace}
      aria-label={t('hero.chooseWorkspace')}
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      onClick={onClick}
    >
      {label === undefined
        ? <IconFolderCloseRegular className={css.folder} size={16} />
        : <IconFolderOpenRegular className={css.folder} size={16} />}
      <span className={css.workspaceLabel}>{label ?? t('hero.chooseWorkspace')}</span>
      <IconChevronDownOutlineRegular className={css.chevron} size={12} />
    </button>
  )
}

/** Empty-conversation chrome and optional owner-provided heading. */
export interface HeroShellProps {
  /** The owner's locale seat. */
  t: HeroTranslate
  /** Authorized renderer for hero slots. */
  renderSlot: ConversationContentProps['renderSlot']
  /** Optional owner-provided headline. */
  headline?: string | undefined
  /** Overlay content after the stack. */
  children?: ReactNode
}

/**
 * Render an optional heading above the resident composer.
 * @param props - hero content.
 * @returns the centered hero.
 */
export function HeroShell({ headline, children }: HeroShellProps) {
  return (
    <div className={css.root}>
      {headline !== undefined && <div className={css.headline}>{headline}</div>}
      {children}
    </div>
  )
}
