/** Desktop bug-report draft dialog; submission opens a browser-confirmed GitHub issue. */
import { useState } from 'react'
import { Button, IconCloseOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { BugReportDraft } from './bug-report-url.ts'
import css from './BugReportDialog.module.css'
import dialogCss from './SignInDialog.module.css'

/** Open-state generation; each open starts an empty local draft. */
export interface BugReportDialogState {
  readonly open: boolean
  readonly seq: number
}

/** Operations injected into the Desktop bug-report dialog. */
export interface BugReportDialogInjected {
  hooks: {
    /** Whether the report dialog is open, plus its draft generation. */
    bugReport: HostObservable<BugReportDialogState>
  }
  /** Forward one validated draft to the browser-opening implementation. */
  submit: (draft: BugReportDraft) => void
  /** Close without opening GitHub. */
  close: () => void
}

/** Composed bug-report dialog props. */
export type BugReportDialogProps = PropsRuntime<'shell.overlay'> & PropsLocale<'settings.account'> & InjectFace<BugReportDialogInjected>

/** Render the root bug-report dialog while opened.
 * @param props - dialog visibility, localized copy, and submit/close actions.
 * @returns the modal, or nothing while closed.
 */
export function BugReportDialog({ useBugReport, submit, close, t }: BugReportDialogProps) {
  const state = useBugReport(value => value)
  if (!state.open) return null
  return <BugReportForm key={state.seq} submit={submit} close={close} t={t} />
}

/** One draft generation; local state resets by key when the dialog reopens. */
function BugReportForm({ submit, close, t }: Pick<BugReportDialogProps, 'submit' | 'close' | 't'>) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const ready = title.trim() !== '' && description.trim() !== ''
  const send = (): void => {
    if (!ready) return
    submit({ title: title.trim(), description: description.trim() })
  }
  return <Modal open headless title={t('reportBug')} onClose={close} className={dialogCss.dialog as string}>
    <div className={dialogCss.content}>
      <div className={dialogCss.header}>
        <h2 className={dialogCss.title}>{t('reportBug')}</h2>
        <button type="button" className={dialogCss.close} aria-label={t('close')} onClick={close}>
          <IconCloseOutlineRegular size={14} />
        </button>
      </div>
      <form className={css.form} onSubmit={(event) => { event.preventDefault(); send() }}>
        <label className={css.field}>
          <span className={css.label}>{t('bugReportTitleLabel')}</span>
          <input className={css.input} value={title} placeholder={t('bugReportTitlePlaceholder')}
            onChange={(event) => { setTitle(event.currentTarget.value) }} />
        </label>
        <label className={css.field}>
          <span className={css.label}>{t('bugReportDescriptionLabel')}</span>
          <textarea className={css.textarea} value={description} placeholder={t('bugReportDescriptionPlaceholder')}
            onChange={(event) => { setDescription(event.currentTarget.value) }} />
        </label>
        <div className={dialogCss.actions}>
          <Button variant="outline" className={dialogCss.secondaryButton} onClick={close}>{t('cancel')}</Button>
          <Button variant="primary" className={dialogCss.primaryButton} disabled={!ready} type="submit">{t('bugReportSubmit')}</Button>
        </div>
      </form>
    </div>
  </Modal>
}
