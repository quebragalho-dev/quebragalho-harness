/** Desktop-only QG account launcher for the sidebar footer. */
import { useState } from 'react'
import { Menu } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { QgBalance, QgRead } from '@deepseek-ai/dsh-qg-account/types'
import { LogoutIcon } from './LogoutIcon.tsx'
import type { QgAccountKey } from './locales/qg.ts'
import css from './QgAccountFooter.module.css'

/** Safe QG account data owned by the client controller. */
export interface QgAccountFooterSnapshot {
  status: 'loading' | 'signed-out' | 'configured' | 'error'
  balance: QgRead<QgBalance> | undefined
  /** Whether the account data is being refreshed without discarding the visible balance. */
  refreshing?: boolean
  signOutBusy: boolean
  signOutError: boolean
  signOutNotice?: boolean
}

/** QG account operations and subscription supplied by the client plugin. */
export interface QgAccountFooterInjected {
  /** Subscribe to the current safe account projection. */
  useAccount: <T>(selector: (snapshot: QgAccountFooterSnapshot) => T) => T
  /** Refresh the account state and live balance. */
  refresh: () => void
  /** Open the existing Desktop device-login flow. */
  signIn: () => void
  /** Remove the local QG credential. */
  signOut: () => Promise<void>
}

/** Props for the sidebar footer registration. */
export type QgAccountFooterProps = PropsRuntime<'sidebar.footer.action'>
  & PropsLocale<'settings.qg-account'> & InjectFace<QgAccountFooterInjected>

function formatBalance(amount: string | null, currency: string): string {
  if (amount === null) return '—'
  const negative = amount.startsWith('-')
  const absolute = negative ? amount.slice(1) : amount
  const [whole = '0', fraction = ''] = absolute.split('.')
  const cents = `${fraction}00`.slice(0, 2)
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${negative ? '-' : ''}${currency} ${grouped},${cents}`
}

export function balanceText(balance: QgRead<QgBalance> | undefined, loading: string, unavailable: string, currency: string): string {
  if (balance === undefined) return loading
  return balance.status === 'ready' ? formatBalance(balance.value.available, currency) : unavailable
}

/**
 * Render the signed-in, signed-out, loading and failed QG account footer states.
 * @param props - sidebar geometry, localized copy and QG account operations.
 * @returns QG account footer content.
 */
export function QgAccountFooter({ wide, useAccount, refresh, signIn, signOut, t }: QgAccountFooterProps) {
  const account = useAccount(value => value)
  const [open, setOpen] = useState(false)
  const label = account.status === 'configured' ? t('signedIn') : t('signedOut')
  if (account.status === 'loading') {
    return <div className={css.root} data-wide={wide} role="status">{t('loading')}</div>
  }
  if (account.status === 'error') {
    return <div className={css.root} data-wide={wide}>
      <button type="button" className={css.retry} onClick={refresh}>{t('retry')}</button>
    </div>
  }
  if (account.status === 'signed-out') {
    return <div className={css.root} data-wide={wide}>
      <button type="button" className={css.trigger} data-wide={wide} onClick={signIn}>
        <span className={css.mark} aria-hidden="true" data-qg-mark />
        {wide && <span className={css.copy}>{label}</span>}
      </button>
    </div>
  }
  const busy = account.signOutBusy
  return <div className={css.root} data-wide={wide}>
    <Menu
      open={open}
      side="top"
      portal
      autoFocus
      anchor={<button type="button" className={css.trigger} data-wide={wide} aria-label={label}
        aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
        <span className={css.mark} aria-hidden="true" data-qg-mark />
        {wide && <span className={css.copy}><span>{label}</span><span className={css.balance}>{balanceText(account.balance, t('loading'), t('unavailable'), t('currency'))}</span></span>}
      </button>}
      items={[{ id: 'signout', label: busy ? t('signingOut') : t('signOut'), icon: <LogoutIcon />, disabled: busy }]}
      onClose={() => { setOpen(false) }}
      onSelect={(id) => {
        if (id !== 'signout') return
        setOpen(false)
        void signOut()
      }}
    />
    {account.signOutError && <span className={css.error} role="alert">{t('signOutFailed')}</span>}
  </div>
}

export type { QgAccountKey }
