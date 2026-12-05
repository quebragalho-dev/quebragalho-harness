/** Desktop welcome presentation; sign-in runs in the Host, not in the renderer. */
import { useEffect, useState } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/src/client/StateDot.tsx'
import type { WelcomeApi, WelcomeState } from '../welcome-api.ts'
import { deviceLoginCopy } from '../welcome-copy.ts'

/**
 * Render QG device sign-in using native operations and localized copy.
 * @param props.api - isolated preload API with no credential access.
 * @returns the welcome page with device-code actions.
 */
export function Welcome({ api }: { api: WelcomeApi }) {
  const { messages: m } = api
  const copy = deviceLoginCopy(api.id)
  const [state, setState] = useState<WelcomeState>()
  const [browserFailed, setBrowserFailed] = useState(false)
  const [cancelFailed, setCancelFailed] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    document.documentElement.lang = api.id
    document.title = m.welcomeTitle
    return api.onAccountState(setState)
  }, [api, m.welcomeTitle])

  async function start() {
    setState({ phase: 'waiting' })
    setBrowserFailed(false)
    setCancelFailed(false)
    try { await api.startSignIn() } catch (_hostFailure) {
      setState(previous => previous?.phase === 'waiting'
        ? { ...previous, phase: 'error', mayHaveIssued: previous.userCode !== undefined } : previous)
    }
  }

  async function cancel() {
    setCancelling(true)
    setCancelFailed(false)
    try { await api.cancelSignIn() } catch (_hostFailure) {
      setCancelFailed(true)
    } finally { setCancelling(false) }
  }

  async function openBrowser() {
    setBrowserFailed(false)
    if (!await api.openBrowser().catch(() => false)) setBrowserFailed(true)
  }

  const phase = state?.phase
  const waiting = phase === 'waiting'
  const retry = phase === 'expired' || phase === 'denied' || phase === 'error' || phase === 'cancelled'
  const titles = {
    waiting: state?.userCode === undefined ? m.welcomeAuthStarting : copy.waiting,
    expired: m.welcomeAuthExpired, denied: copy.denied, error: m.welcomeAuthFailed,
    cancelled: copy.cancelled, approved: copy.approved,
  }

  return <>
    <div className="titlebar" aria-hidden="true" />
    <main className="welcome" aria-labelledby={phase === undefined ? 'welcome-heading' : 'auth-status'}>
      <div className="brand">
        <img className="mascot" src="assets/qg.png" alt={m.welcomeBrand} width="40" height="40" />
        <span className="brand-name">quebra <em>galho</em></span>
      </div>
      <div id="tagline" className="tagline" hidden={phase !== undefined}>
        <h1 id="welcome-heading"><span>{m.welcomeTaglineBefore}</span><em>{m.welcomeTaglineBrand}</em><span>{m.welcomeTaglineAfter}</span></h1>
        <p id="welcome-description">{m.welcomeDescription}</p>
      </div>
      <section id="auth-page" className={`key-heading ${waiting ? 'auth-waiting' : phase === 'expired' ? 'auth-expired' : ''}`}
        hidden={phase === undefined} aria-live="polite">
        <h1 id="auth-status">{phase === undefined ? undefined : titles[phase]}</h1>
        {state?.userCode !== undefined && <p id="auth-user-code"><code>{state.userCode}</code></p>}
        {waiting && state?.verificationUri !== undefined && <>
          <button id="auth-open-browser" className="copy-link" type="button" onClick={() => { void openBrowser() }}>{copy.openBrowser}</button>
          {browserFailed && <p role="alert">{copy.browserFailed} {state.verificationUri}</p>}
        </>}
        {waiting && cancelFailed && <p role="alert">{copy.cancelFailed}</p>}
        {state?.mayHaveIssued === true && <p role="alert">{copy.keyMayExist}</p>}
      </section>
      <div id="auth-actions" className="actions" hidden={phase === undefined}>
        <button id="auth-loading" className="primary" type="button" hidden={!waiting && phase !== 'approved'} disabled aria-label={m.welcomeAuthExchanging}>
          <StateDot state="ongoing" size={16} className="welcome-loading" />
        </button>
        <button id="auth-retry" className="primary" type="button" hidden={!retry} onClick={() => { void start() }}>{m.welcomeAuthRetry}</button>
        <button id="auth-cancel" className="secondary" type="button" hidden={!waiting} disabled={cancelling}
          onClick={() => { void cancel() }}>{m.welcomeAuthCancel}</button>
      </div>
      <div id="entry-actions" className="actions" hidden={phase !== undefined}>
        <button id="sign-in" className="primary" type="button" onClick={() => { void start() }}>{m.welcomeSignIn}</button>
        <button id="create-account" className="secondary" type="button" onClick={() => { void api.openCreateAccount() }}>{m.welcomeCreateAccount}</button>
      </div>
    </main>
  </>
}
