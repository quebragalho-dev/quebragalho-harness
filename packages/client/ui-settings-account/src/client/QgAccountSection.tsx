/** Desktop QG account settings backed by the sidebar's account projection. */
import { Button, IconUserOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { balanceText, type QgAccountFooterInjected } from './QgAccountFooter.tsx'
import css from './AccountSection.module.css'

/** Account settings slot with the shared QG account actions. */
export type QgAccountSectionProps = PropsRuntime<'settings.section'>
  & PropsLocale<'settings.qg-account'> & InjectFace<QgAccountFooterInjected>

/** @param props - settings navigation icon size. @returns the account icon. */
export function QgAccountSectionIcon({ size }: PropsRuntime<'settings.section.icon'>) {
  return <IconUserOutlineMedium size={size} />
}

/** @param props - localized account state and actions. @returns Desktop account settings. */
export function QgAccountSection({ t, useAccount, refresh, signIn, signOut }: QgAccountSectionProps) {
  const account = useAccount(value => value)
  return <section className={css.section} aria-label={t('signedIn')}>
    <div className={css.card}>
      <div className={css.identityCopy}>
        <span className={css.name}>{t('signedIn')}</span>
        <span className={css.status}>{account.status === 'configured' ? t('connected')
          : account.status === 'signed-out' ? t('disconnected')
            : account.status === 'loading' ? t('loading') : t('unavailable')}</span>
      </div>
      {account.status === 'signed-out' && <Button variant="primary" onClick={signIn}>{t('signIn')}</Button>}
      {account.status === 'configured' && <Button disabled={account.signOutBusy} onClick={() => { void signOut() }}>
        {t(account.signOutBusy ? 'signingOut' : 'signOut')}
      </Button>}
      {account.status === 'error' && <Button onClick={refresh}>{t('retry')}</Button>}
    </div>
    {account.status === 'configured' && <div className={css.balanceCard}>
      <div className={css.row}><span>{t('balance')}</span>
        <span>{balanceText(account.balance, t('loading'), t('unavailable'), t('currency'))}</span></div>
    </div>}
    {account.signOutError && <span role="alert">{t('signOutFailed')}</span>}
    {account.signOutNotice && <span role="status">{t('signedOutNotice')}</span>}
  </section>
}
