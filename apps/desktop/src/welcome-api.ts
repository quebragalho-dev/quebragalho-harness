/** Operations available only to the isolated native welcome window. */
import type { DesktopLocale } from './locale.ts'

/** Private native welcome channels, installed only while its window exists. */
export const WELCOME_IPC = {
  start: 'dsh-welcome:start', cancel: 'dsh-welcome:cancel', openBrowser: 'dsh-welcome:open-browser',
  createAccount: 'dsh-welcome:create-account', state: 'dsh-welcome:state',
} as const

/** Public fields of a QG sign-in attempt; browser-launch metadata stays in Main. */
export interface WelcomeState {
  readonly phase: 'waiting' | 'approved' | 'denied' | 'expired' | 'error' | 'cancelled'
  readonly userCode?: string
  readonly verificationUri?: string
  readonly mayHaveIssued?: boolean
}

/** QG device sign-in controls; none accepts a credential or a URL. */
export interface WelcomeOperations {
  /** @returns after the Host admits the start command. */
  startSignIn(): Promise<void>
  /** @returns after the Host settles the active attempt. */
  cancelSignIn(): Promise<void>
  /** @returns whether Main opened the current approved browser destination. */
  openBrowser(): Promise<boolean>
  /** @returns whether Main opened the validated QG account creation URL. */
  openCreateAccount(): Promise<boolean>
}

/** The renderer receives localized copy and the safe sign-in projection. */
export type WelcomeApi = DesktopLocale & WelcomeOperations & {
  /** @param listener - state recipient. @returns subscription disposer. */
  onAccountState(listener: (state: WelcomeState) => void): () => void
}
