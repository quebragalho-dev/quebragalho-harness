/** Account settings registration and reconnecting Remote subscription. */
import { useSyncExternalStore } from 'react'
import type {} from '@deepseek-ai/dsh-client-product-analytics/client'
import type { TranscriptViewMode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { Context } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-api-remote-access/client'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { AccountUpdate, AccountDetails } from '@deepseek-ai/dsh-deepseek-account/types'
import type {} from '@deepseek-ai/dsh-qg-account/remote'
import type { OnboardingChange } from './onboarding-contract.ts'
import type { PlatformBridge } from './PlatformOverlay.tsx'
import { ContactConfig, CONTACT_CONFIG_GLOBAL } from '../contact-config.ts'
import { contactUrl } from './contact-url.ts'
import { authorizeUrlWithTheme } from './authorize-url.ts'
import { BrowserLogin } from './browser-login.ts'
import { AccountOnboarding } from './AccountOnboarding.tsx'
import { AccountPlatformHost, type AccountPlatformHostInjected } from './AccountPlatformHost.tsx'
import { AccountMenu } from './AccountMenu.tsx'
import { AccountNotices } from './AccountNotices.tsx'
import { createPlatformPages, type PlatformPages } from './platform-pages.ts'
import { AccountSection, type AccountSnapshot, type AccountSectionInjected } from './AccountSection.tsx'
import { accountClientMetadata } from './client-metadata.ts'
import { en, ja, es, fr, de, ru, pt, zh, type AccountKey } from './locales.ts'
import { qgAccount, type QgAccountKey } from './locales/qg.ts'
import { QgAccountFooter, type QgAccountFooterSnapshot } from './QgAccountFooter.tsx'
import { QgAccountSection, QgAccountSectionIcon } from './QgAccountSection.tsx'
import { AccountQuotaNotice, type AccountQuotaNoticeInjected } from './AccountQuotaNotice.tsx'
import { DESKTOP_ONBOARDING_NAMESPACE, type OnboardingSettings } from '../onboarding-settings.ts'
import { DesktopOnboardingController } from './onboarding-state.ts'
import { DesktopOnboardingEntry, type DesktopOnboardingInjected } from './DesktopOnboardingEntry.tsx'
import { readOnboardingApiKeyPresence } from './onboarding-credentials.ts'
import { refreshAfterReturn } from './account-refresh.ts'
import { AccountAvatarLoader } from './account-avatar.ts'
import { BugReportDialog, type BugReportDialogInjected, type BugReportDialogState } from './BugReportDialog.tsx'
import { buildBugReportUrl, type BugReportDraft } from './bug-report-url.ts'
export type { AccountSectionInjected, AccountSectionProps } from './AccountSection.tsx'
export type { AccountMenuProps } from './AccountMenu.tsx'
export type { AccountSnapshot } from './AccountSection.tsx'
export type { AccountKey } from './locales.ts'
export type { AccountUi, AccountUiState, AccountNotificationsOwnerProps } from './account-ui.ts'
export type { BugReportDialogInjected, BugReportDialogProps, BugReportDialogState } from './BugReportDialog.tsx'
export type { BugReportDraft } from './bug-report-url.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    'settings.account': AccountKey
    'settings.qg-account': QgAccountKey
  }
}

/** Cross-plugin entry to Desktop's browser-confirmed bug report draft. */
export interface BugReportUi {
  /** Open an empty bug-report draft. */
  open(): void
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Desktop bug-report dialog; absent in ordinary Web compositions. */
    bugReportUi: BugReportUi
    /** Cross-plugin entry to the account sign-in dialog; present while this Peer may watch the account. */
    accountSignIn: {
      /** Show the sign-in dialog and start a browser attempt; call it from the user's click so the tab can preopen. */
      open(): void
    }
  }
}

/** Services required by account settings; `uiResponsive` owns the desktop introduction's `useMediaQuery` prop. */
export const inject = [
  'slots', 'locale', 'remote', 'remote.account', 'remote.qgAccount', 'remote.session', 'theme', 'configForms', 'remoteAccess', 'uiResponsive',
]
/** Register account UI in Desktop and plain Web clients. @param ctx - client plugin context. */
export function apply(ctx: Context): void {
  const desktop = 'dshDesktop' in globalThis
  ctx.effect(() => ctx.locale.register('settings.account', { en, zh, ja, es, fr, de, ru, pt }), 'account: dictionaries')
  const t = ctx.locale.bind('settings.account')
  const page = globalThis as Partial<Record<typeof CONTACT_CONFIG_GLOBAL, unknown>>
  const config = ContactConfig(page[CONTACT_CONFIG_GLOBAL] ?? {})
  let snapshot: AccountSnapshot = {
    view: undefined, details: undefined, avatar: undefined, failed: false, loginVisible: false, desktopOnboardingVisible: desktop,
  }
  // Desktop main opens the authorization page natively; a plain browser opens it in a tab it owns.
  const browser = new BrowserLogin(url => authorizeUrlWithTheme(url, ctx.theme.getTheme().active.colorScheme))
  ctx.effect(() => () => { browser.dispose() }, 'account: pending browser window')
  const bugReportState = createSnapshotStore<BugReportDialogState>({ open: false, seq: 0 })
  const closeBugReport = (): void => {
    const state = bugReportState.getSnapshot()
    if (state.open) bugReportState.set({ ...state, open: false })
  }
  const openBugReport = (): void => {
    const state = bugReportState.getSnapshot()
    bugReportState.set({ open: true, seq: state.seq + 1 })
  }
  const submitBugReport = (draft: BugReportDraft): void => {
    closeBugReport()
    void (async () => {
      let deviceInfo = ''
      try {
        deviceInfo = await (globalThis as typeof globalThis & { dshDesktop?: { deviceInfo?: () => Promise<string> } })
          .dshDesktop?.deviceInfo?.() ?? ''
      } catch (_error) {
        // Native device metadata is optional; the issue still carries the draft and app version.
      }
      window.open(buildBugReportUrl({ ...draft, version: process.env.DSH_CLIENT_VERSION, deviceInfo }), '_blank', 'noopener,noreferrer')
    })()
  }
  const listeners = new Set<() => void>()
  const publish = (value: AccountSnapshot) => { snapshot = value; for (const listener of listeners) listener() }
  const avatar = new AccountAvatarLoader((value) => { publish({ ...snapshot, avatar: value }) })
  ctx.effect(() => () => { avatar.dispose() }, 'account: profile picture lifetime')
  /** @param locale - requested language. @returns client metadata with the current timezone. */
  const client = (locale: string) => accountClientMetadata(locale, process.env.DSH_CLIENT_VERSION)
  ctx.provide('accountUi', { getSnapshot: () => snapshot, clientMetadata: client })
  let revision = 0
  let refreshing: Promise<void> | undefined
  const refresh = (): Promise<void> => {
    if (snapshot.view?.status !== 'credential-stored') return Promise.resolve()
    if (refreshing !== undefined) return refreshing
    const generation = revision
    const read = async <K extends keyof AccountDetails>(field: K,
      query: () => Promise<AccountDetails[K] | null>) => {
      let value: AccountDetails[K] | null
      try { value = await query() }
      catch { value = { status: 'failed' } }
      if (value?.status === 'failed') console.error('[deepseek-account] account read failed', { field })
      if (generation === revision && value !== null) publish({ ...snapshot, details: { ...snapshot.details, [field]: value } })
    }
    const request = Promise.all([
      read('profile', async () => {
        const result = await ctx.remote.account.getProfile(client(ctx.locale.getSnapshot().active))
        if (!result.ok) throw new Error('account profile failed')
        if (generation === revision && result.value?.status === 'ready') avatar.setUrl(result.value.value.avatarUrl)
        return result.value
      }),
      read('balance', async () => {
        const result = await ctx.remote.account.getBalance(client(ctx.locale.getSnapshot().active))
        if (!result.ok) throw new Error('account balance failed')
        return result.value
      }),
    ]).then(() => undefined)
    refreshing = request
    void request.finally(() => { if (refreshing === request) refreshing = undefined })
    return request
  }
  ctx.effect(() => () => { revision++ }, 'account: details request lifetime')
  // The account stream, and the reads it starts, follow access to this host's account state.
  ctx.remoteAccess.whenAccess('account/watch', function* () {
    const stream = ctx.remote.$stream<AccountUpdate>({
      name: 'account', open: signal => ctx.remote.account.watch(signal), ended: () => new Error('account stream ended'),
      carrierFailed: () => {
        publish({ ...snapshot, failed: true })
        ctx.emit('account-ui/change', snapshot, true)
      },
    })
    let accountGeneration = 0
    // Read across closures: the disposer ends this grant while the frame loop awaits.
    const grant = { ended: false }
    // Revocation clears shared account state before another access grant can start.
    yield () => {
      grant.ended = true
      revision++
      refreshing = undefined
      avatar.reset()
      browser.dispose()
      const { loginFailed: _loginFailed, ...current } = snapshot
      publish({ ...current, view: undefined, details: undefined, avatar: undefined, failed: false, loginVisible: false })
      ctx.emit('account-ui/change', snapshot, true)
      return stream.dispose()
    }
    void (async () => {
      for await (const frame of stream) {
        // A frame the stream delivered before the revocation is not this grant's to apply.
        if (grant.ended) return
        const credentialsChanged = frame.value.type === 'credentials-changed'
        const view = frame.value.state
        const generationChanged = frame.generation !== accountGeneration
        const reset = credentialsChanged || generationChanged || snapshot.view?.status !== view.status || snapshot.failed
        accountGeneration = frame.generation
        revision++
        refreshing = undefined
        avatar.reset()
        const initialize = view.status === 'credential-stored' && view.attempt?.phase === 'succeeded'
          && snapshot.view?.attempt?.phase !== 'succeeded'
        publish({ ...snapshot, view, details: undefined, avatar: undefined, failed: false })
        browser.update(view)
        frame.accept()
        ctx.emit('account-ui/change', snapshot, reset)
        if (initialize) void (async () => {
          try {
            const initialized = await ctx.remote.session.initializeDefaultModel()
            if (!initialized.ok) console.error('[deepseek-account] default model initialization failed', { reason: 'refused' })
          } catch (_error) {
            console.error('[deepseek-account] default model initialization failed', { reason: 'disconnected' })
          }
        })()
        void refresh()
      }
    })().catch(() => {
      if (!grant.ended) {
        publish({ ...snapshot, failed: true })
        ctx.emit('account-ui/change', snapshot, true)
      }
    })
  })
  const nativePlatform = (globalThis as typeof globalThis & { dshPlatform?: PlatformBridge }).dshPlatform
  // One request channel for the single native Platform view. It always exists
  // so every entry can observe whether a page is showing; only a native bridge
  // lets an entry request one.
  const platformPages = createPlatformPages()
  ctx.effect(() => () => { platformPages.dispose() }, 'account: platform page request')
  // Extensions share explicit refreshes; profile and wallet reads remain coalesced.
  const refreshAccount = async (): Promise<void> => {
    avatar.retry()
    await Promise.all([refresh(), ctx.parallel('account-ui/refresh')])
  }
  /**
   * Narrow the shared channel to one surface's post-return read: only a viewer
   * returning from top-up re-reads, so a superseded page or a plugin teardown
   * never triggers account work.
   * @param reRead - that surface's read after a returned top-up page.
   * @returns the opener that surface injects.
   */
  const platformPageOpener = (reRead: () => Promise<void>): PlatformPages['open'] =>
    (page, onClose) => platformPages.open(page, (reason) => {
      onClose(reason)
      if (reason === 'returned' && page === 'top-up') void refreshAfterReturn(refreshing, reRead)
    })
  const operations: AccountSectionInjected = {
    avatarFailed: (value) => { avatar.failed(value) },
    subscribeSessionExpired: listener => ctx.remote.$on('deepseek-account/session-expired', listener),
    subscribeModelSignInRequired: listener => ctx.remote.$on('deepseek-account/model-sign-in-required', listener),
    ...nativePlatform === undefined ? {} : { openPlatformPage: platformPageOpener(refreshAccount) },
    refreshAccount,
    contactUs() {
      if (desktop) {
        openBugReport()
        return
      }
      // Sample the account, build and environment before awaiting native information, so
      // a profile the read outlasts cannot replace the UID this click reported.
      const profile = snapshot.details?.profile
      const context = {
        uid: profile?.status === 'ready' ? profile.value.id : null,
        version: process.env.DSH_CLIENT_VERSION,
        width: window.screen.width, height: window.screen.height, pixelRatio: window.devicePixelRatio,
      }
      const openForm = (deviceInfo: string): void => {
        window.open(contactUrl(config, { ...context, deviceInfo }), '_blank', 'noopener,noreferrer')
      }
      const readDeviceInfo = (globalThis as typeof globalThis & {
        dshDesktop?: { deviceInfo?: () => Promise<string> }
      }).dshDesktop?.deviceInfo
      if (readDeviceInfo === undefined) {
        // A plain browser, or a Desktop bridge without the optional reader, reports the renderer user agent.
        openForm(navigator.userAgent)
        return
      }
      void (async () => {
        let deviceInfo = ''
        try { deviceInfo = await readDeviceInfo() }
        catch (_error) {
          // Native information is optional; the questionnaire opens without it.
        }
        openForm(deviceInfo)
      })()
    },
    feedbackMode: desktop ? 'bug-report' as const : 'form' as const,
    hideDeepSeekSignIn: desktop,
    showLogin(visible) { publish({ ...snapshot, loginVisible: visible }) },
    setOnboarding(active) { publish({ ...snapshot, onboarding: active }) },
    hooks: {
      account: {
        getSnapshot: () => snapshot,
        subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
      },
    },
    async start() {
      publish({ ...snapshot, loginVisible: true, loginFailed: false })
      const transport = (globalThis as typeof globalThis & {
        __DSH_TRANSPORT__?: { streamBaseUrl?: string }
      }).__DSH_TRANSPORT__
      const request = async () => {
        const result = await ctx.remote.account.startSignIn(client(ctx.locale.getSnapshot().active),
          desktop && transport?.streamBaseUrl !== undefined ? new URL(transport.streamBaseUrl).origin : window.location.origin,
          desktop ? 'desktop' : 'web')
        if (!result.ok) throw new Error('account start failed')
        return result.value
      }
      try {
        if (desktop) await request()
        else await browser.start(request, () => snapshot.view)
      } catch (error) {
        publish({ ...snapshot, loginFailed: true })
        throw error
      }
    },
    async cancel(id) { const result = await ctx.remote.account.cancelSignIn(id); if (!result.ok) throw new Error('account cancel failed') },
    async hasRunningAccountTasks() {
      const result = await ctx.remote.account.hasRunningAccountTasks()
      if (!result.ok) throw new Error('account task query failed')
      return result.value
    },
    async signOut() {
      const result = await ctx.remote.account.signOut(client(ctx.locale.getSnapshot().active))
      if (result.ok) return
      throw result.error
    },
  }
  if (desktop) {
    ctx.provide('bugReportUi', { open: openBugReport })
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'account.bug-report', locale: 'settings.account',
      inject: (): BugReportDialogInjected => ({
        hooks: { bugReport: bugReportState },
        submit: submitBugReport,
        close: closeBugReport,
      }),
    }, BugReportDialog))
    ctx.effect(() => ctx.locale.register('settings.qg-account', qgAccount), 'account: QG dictionaries')
    const qgListeners = new Set<() => void>()
    let qgSnapshot: QgAccountFooterSnapshot = {
      status: 'loading', balance: undefined, refreshing: true, signOutBusy: false, signOutError: false,
    }
    let qgRefresh: Promise<void> | undefined
    let qgRefreshDirty = false
    const publishQG = (next: QgAccountFooterSnapshot): void => {
      qgSnapshot = next
      for (const listener of qgListeners) listener()
    }
    const refreshQG = (): Promise<void> => {
      if (qgRefresh !== undefined) {
        qgRefreshDirty = true
        return qgRefresh
      }
      qgRefresh = (async () => {
        publishQG({ ...qgSnapshot, status: qgSnapshot.status === 'configured' ? 'configured' : 'loading', refreshing: true })
        try {
          const state = await ctx.remote.qgAccount.state()
          if (!state.ok || state.value.status !== 'configured') {
            publishQG({ status: state.ok && state.value.status === 'signed-out' ? 'signed-out' : 'error',
              balance: undefined, refreshing: false, signOutBusy: false, signOutError: false })
            return
          }
          const balance = await ctx.remote.qgAccount.balance()
          publishQG({ status: 'configured', balance: balance.ok ? balance.value : { status: 'failed', code: 'network' },
            refreshing: false, signOutBusy: false, signOutError: false })
        } catch (_error) {
          publishQG({ status: 'error', balance: undefined, refreshing: false, signOutBusy: false, signOutError: false })
        }
      })().finally(() => {
        qgRefresh = undefined
        if (qgRefreshDirty) {
          qgRefreshDirty = false
          void refreshQG()
        }
      })
      return qgRefresh
    }
    const signInQG = (): void => {
      const bridge = (globalThis as typeof globalThis & {
        dshOnboarding?: { openWelcome?: () => Promise<void> }
      }).dshOnboarding
      void bridge?.openWelcome?.().catch((_error: unknown) => { publishQG({ ...qgSnapshot, status: 'error' }) })
    }
    const signOutQG = async (): Promise<void> => {
      publishQG({ ...qgSnapshot, signOutBusy: true, signOutError: false })
      try {
        const result = await ctx.remote.qgAccount.signOut()
        if (!result.ok || result.value.status === 'failed') throw new Error('qg account sign-out failed')
        await refreshQG()
        publishQG({ ...qgSnapshot, signOutNotice: true })
      } catch (_error) {
        publishQG({ ...qgSnapshot, signOutBusy: false, signOutError: true })
      }
    }
    const useQGAccount = <T>(selector: (value: QgAccountFooterSnapshot) => T): T => useSyncExternalStore(
      (listener) => { qgListeners.add(listener); return () => { qgListeners.delete(listener) } },
      () => selector(qgSnapshot), () => selector(qgSnapshot),
    )
    ctx.effect(() => {
      void refreshQG()
      const bridge = (globalThis as typeof globalThis & {
        dshOnboarding?: { onWorkspaceEntered?: (listener: () => void) => () => void }
      }).dshOnboarding
      const disposeWorkspaceEntered = bridge?.onWorkspaceEntered?.(() => { void refreshQG() })
      const disposeSessionStatus = ctx.remote.$on('api-session/status', (_sessionId, running) => {
        if (!running) void refreshQG()
      })
      const onWindowFocus = (): void => { void refreshQG() }
      window.addEventListener('focus', onWindowFocus)
      return () => {
        disposeWorkspaceEntered?.()
        disposeSessionStatus()
        window.removeEventListener('focus', onWindowFocus)
      }
    }, 'account: QG footer lifetime')
    ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
      name: 'sidebar.footer.action', id: 'qg-account-footer', order: 20, locale: 'settings.qg-account',
      inject: () => ({ useAccount: useQGAccount, refresh: () => { void refreshQG() }, signIn: signInQG, signOut: signOutQG }),
    }, QgAccountFooter))
    ctx.slots.inject('settings.section', () => ctx.slots.register({
      name: 'settings.section', id: 'qg-account', order: -10,
      label: () => ctx.locale.bind('settings.qg-account')('signedIn'), locale: 'settings.qg-account',
      inject: () => ({ useAccount: useQGAccount, refresh: () => { void refreshQG() }, signIn: signInQG, signOut: signOutQG }),
    }, QgAccountSection))
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
      name: 'settings.section.icon', id: 'qg-account',
    }, QgAccountSectionIcon))
    const controller = new DesktopOnboardingController(
      ctx.configForms.get<OnboardingSettings>(DESKTOP_ONBOARDING_NAMESPACE),
      ctx.configForms.get<{ transcriptView?: TranscriptViewMode | null; performanceUsage: 'compact' | 'detailed' }>('ui-chat'),
      enabled => ctx.configForms.developerTools.setEnabled(enabled),
      operations.hooks.account,
      readOnboardingApiKeyPresence,
      ctx.configForms.describe(),
    )
    ctx.effect(() => () => { controller.dispose() }, 'account: desktop onboarding lifetime')
    ctx.effect(() => {
      const refreshCredentials = () => { controller.invalidateCredentials() }
      const disposers = [
        ctx.remote.$on('credentials/reference-updated', refreshCredentials),
        ctx.remote.$on('llm/adapters-updated', refreshCredentials),
        ctx.configForms.describe().subscribe(refreshCredentials),
      ]
      return () => { for (const dispose of disposers) dispose() }
    }, 'account: desktop credential readiness')
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'desktop-onboarding', locale: 'settings.account',
      inject: (): DesktopOnboardingInjected => ({
        hooks: { account: operations.hooks.account, onboarding: controller.state },
        setVisible: (visible: boolean) => {
          if (snapshot.desktopOnboardingVisible !== visible) publish({ ...snapshot, desktopOnboardingVisible: visible })
        },
        // Onboarding's recharge return re-reads profile and balance only.
        ...nativePlatform === undefined ? {} : { openPlatformPage: platformPageOpener(refresh) },
        update: (change: OnboardingChange) => controller.update(change),
        complete: (reason: 'completed' | 'skipped') => controller.complete(reason),
        retry: () => controller.retry(),
        track: (name, attributes) => ctx.get('productAnalytics')?.track(name, attributes),
      }),
    }, DesktopOnboardingEntry))
  }
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.models.sign-in', () => ctx.slots.register({
    name: 'settings.models.sign-in', locale: 'settings.account', inject: () => operations,
  }, AccountOnboarding)))
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('shell.quota-notice', () => ctx.slots.register({
    name: 'shell.quota-notice', locale: 'settings.account',
    select: owner => owner.code === 'ACCOUNT_QUOTA' ? owner : null,
    inject: (): AccountQuotaNoticeInjected => ({
      hooks: { account: operations.hooks.account, platformPage: platformPages },
      ...nativePlatform === undefined ? {} : { openPlatformPage: platformPageOpener(refreshAccount) },
    }),
  }, AccountQuotaNotice)))
  if (nativePlatform !== undefined) {
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay', id: 'account.platform-page', locale: 'settings.account',
      inject: (): AccountPlatformHostInjected => ({
        platform: nativePlatform, hooks: { page: platformPages },
        closePage: platformPages.close,
      }),
    }, AccountPlatformHost))
  }
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher', locale: 'settings.account', inject: () => operations,
  }, AccountMenu)))
  ctx.remoteAccess.whenAccess('account/watch', () => {
    const withdraw = ctx.reflect.provide('accountSignIn', { open: () => { void operations.start().catch((_shownInDialog: unknown) => {
      // start() already published loginFailed, which the sign-in dialog renders for this attempt.
    }) } })
    return () => { void withdraw() }
  })
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.notice', () => ctx.slots.register({
    name: 'settings.notice', inject: () => operations,
    children: { 'settings.launcher.notifications': { kind: 'single', scope: 'root' } },
  }, AccountNotices)))
  ctx.remoteAccess.whenAccess('account/watch', () => ctx.slots.inject('settings.section', () => {
    let unregister: (() => void) | undefined
    const update = () => {
      if (snapshot.view?.status === 'credential-stored') {
        unregister ??= ctx.slots.register({
          name: 'settings.section', id: 'account', order: -10, label: () => t('nav'),
          locale: 'settings.account', inject: () => operations,
        }, AccountSection)
      } else {
        unregister?.()
        unregister = undefined
      }
    }
    listeners.add(update)
    update()
    return () => { listeners.delete(update); unregister?.() }
  }))
}
