import { lazy, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, LockKeyhole, LogOut, Mail } from 'lucide-react'
import { auth, LinkLimit, recheck, setSessionTag, type Session } from './session'
import {
  readCopy,
  checkAccount,
  forgetCopy,
  offlineKey,
  retryOfflineRemoval,
  type Copy,
} from '../../data/offline'
import { AccountDialog, Onboarding } from './Onboarding'
import { cleanupWarning } from '../../data/cleanupWarning'
import { clearReminders, android } from '../../native/notifications'
import { returned, takeSignInReturn } from '../../native/links'
import { PrivacyLinks, downloadPage } from './PrivacyLinks'
import { AndroidDownload, AndroidPage } from './AndroidDownload'
import { inDemo, startDemo } from './reviewMode'
import { Invitation } from './Invitation'
import { forgetDeletion, pendingDeletion, removeBrowserPlan } from './browserPlan'
import './auth.css'

const OfflineView = lazy(async () => ({ default: (await import('../history/SavedWeeks')).OfflineView }))
export const Planner = lazy(async () => {
  try {
    return { default: (await import('../../app/App')).App }
  } catch {
    return {
      default: () => (
        <main className="wrap">
          <h1>Couldn’t load your planner</h1>
          <p className="muted">Check your connection, then reload Meal Tally.</p>
          <button className="primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </main>
      ),
    }
  }
})

function SignIn({
  review,
  refresh,
  resendAfter,
  registration,
  pendingSignup,
  failedReturn,
}: {
  refresh: () => Promise<void>
  resendAfter?: number
  registration?: boolean
  pendingSignup?: boolean
  review?: boolean
  failedReturn: number
}) {
  const [signup, setSignup] = useState(!!registration && !!pendingSignup)
  const [showDemo, setShowDemo] = useState(false)
  const [role, setRole] = useState<'owner' | 'adult'>('owner')
  const [email, setEmail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const address = email.trim().toLowerCase()
  const dottedGmail = address.endsWith('@gmail.com') && address.split('@')[0].includes('.')
  const [lastSignup, setLastSignup] = useState(false)
  const [lastAddress, setLastAddress] = useState('')
  const [sent, setSent] = useState(resendAfter !== undefined)
  const [retryAt, setRetryAt] = useState(() => Date.now() + (resendAfter ?? 0) * 1000)
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000))
  const waiting = remaining > 0
  const blocked =
    waiting && (!lastAddress || !address || (lastAddress === address && (!signup || lastSignup)))
  const countdown = Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')
  function wait(seconds: number) {
    const start = Date.now()
    setNow(start)
    setRetryAt(start + seconds * 1000)
  }
  useEffect(() => {
    if (!waiting) return
    const tick = () => setNow(Date.now())
    const timer = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [waiting])
  const [error, setError] = useState(() =>
    new URLSearchParams(location.search).get('signin') === 'retry'
      ? android
        ? 'This link couldn’t sign you in. Open the latest email link on this phone or request a new link.'
        : 'This link couldn’t sign you in. Open the latest email in the same browser that requested it, or request a new link.'
      : '',
  )
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (failedReturn)
      setError(
        'That link couldn’t sign you in. Open the newest email on this phone or request a fresh link in Meal Tally.',
      )
  }, [failedReturn])
  useEffect(() => {
    const resume = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', resume)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', resume)
    }
  }, [refresh])
  function editEmail() {
    setSent(false)
    setError('')
    requestAnimationFrame(() => input.current?.select())
  }
  async function submit(resend = false) {
    if (busy || (resend && !address) || ((!sent || resend) && blocked)) return
    setError('')
    setBusy(true)
    try {
      if (sent && !resend) {
        await refresh()
        setError(
          android
            ? 'Still waiting for sign-in. Open the newest email link in Meal Tally on this phone.'
            : 'Still waiting for sign-in. Open the newest link in the browser profile that requested it. This check doesn’t send another email.',
        )
      } else {
        await auth('link', {
          email: address,
          ...(signup && registration ? { signup: true } : {}),
          ...(android ? { android: true } : {}),
          ...(downloadPage() ? { download: true } : {}),
        })
        // Keep the address in component memory only. A correction can be sent
        // immediately, while an identical request still observes the timer.
        setLastSignup(signup)
        setLastAddress(address)
        wait(60)
        setSent(true)
      }
    } catch (e) {
      if (e instanceof LinkLimit) {
        setLastAddress('')
        wait(e.seconds)
      }
      setError(
        e instanceof Error && e.name === 'Error' && e.message
          ? e.message
          : 'Couldn’t reach Meal Tally. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  if (review && showDemo)
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          setBusy(true)
          setError('')
          try {
            await startDemo(String(new FormData(e.currentTarget).get('code') ?? '').trim(), role)
            await refresh()
          } catch (failure) {
            setError(
              failure instanceof Error && failure.name === 'Error'
                ? failure.message
                : 'Couldn’t open the demo. Try again.',
            )
          } finally {
            setBusy(false)
          }
        }}
      >
        <h1>Review a sample household</h1>
        <p className="muted">
          Use sample data only. Each visit starts fresh. Sync, email and shopping are simulated. Device
          reminders and downloaded files are real.
        </p>
        <label>
          Demo role
          <select
            disabled={busy}
            value={role}
            onChange={(e) => setRole(e.target.value === 'owner' ? 'owner' : 'adult')}
          >
            <option value="owner">Household owner</option>
            <option value="adult">Invited adult</option>
          </select>
        </label>
        <label>
          Demo access code
          <input type="password" name="code" autoComplete="off" maxLength={128} required disabled={busy} />
        </label>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Opening…' : 'Start demo'}
        </button>
        <button
          type="button"
          className="switch-account"
          disabled={busy}
          onClick={() => {
            setShowDemo(false)
            setError('')
          }}
        >
          Back to sign in
        </button>
      </form>
    )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {downloadPage() ? (
        <h2>{sent ? 'Check your email' : signup ? 'Create your account' : 'Sign in to download'}</h2>
      ) : (
        <h1>{sent ? 'Check your email' : signup ? 'Create your account' : 'Sign in to Meal Tally'}</h1>
      )}
      {sent ? (
        <>
          {address && (
            <div className="link-address">
              <strong dir="ltr">{address}</strong>
              <button type="button" onClick={editEmail} disabled={busy}>
                Change email
              </button>
            </div>
          )}
          <p className="muted">
            {registration
              ? signup
                ? 'Use the confirmation link to verify your address. If you already have an account, use the sign-in link instead.'
                : 'If you have an account, your link will arrive at this exact address. New here? Choose Create account below.'
              : 'Only your exact approved address receives a link. Check the spelling, including dots and any + alias.'}
          </p>
          <p className="muted">
            {android
              ? 'Open the newest link on this phone. Choose Meal Tally if asked. If it opens in a browser, enable Open supported links for Meal Tally in Android settings, then request a new link.'
              : 'Open the newest link once in this browser profile. If you started in a private window, open it there too.'}
          </p>
        </>
      ) : (
        <p className="muted">
          {registration
            ? signup
              ? 'Verify your email to start a private household or join one by invitation. No password needed.'
              : android
                ? 'Enter your email and open the one-time link on this phone.'
                : 'Enter your email and open the one-time sign-in link in this browser.'
            : android
              ? 'This pilot is invite-only. Enter your approved email and open the one-time link on this phone.'
              : 'This pilot is invite-only. Enter your approved email and open the one-time link in this browser.'}
        </p>
      )}
      {!sent && (
        <label>
          Email address
          <input
            ref={input}
            type="email"
            autoComplete="email"
            aria-describedby={dottedGmail ? 'gmail-spelling' : undefined}
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@example.com"
            maxLength={254}
            required
            value={email}
            disabled={busy}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      )}
      {!sent && dottedGmail && (
        <p className="notice" id="gmail-spelling" role="status">
          Gmail ignores dots in the username. Meal Tally needs the dots to match your address exactly.
        </p>
      )}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy || (!sent && blocked)} className="primary">
        {busy
          ? 'Please wait…'
          : sent
            ? 'Check sign-in status'
            : blocked
              ? 'Try again in ' + countdown
              : signup
                ? 'Send verification link'
                : 'Email me a link'}
        {sent ? <ArrowRight size={18} /> : <Mail size={18} />}
      </button>
      {sent && (
        <button
          type="button"
          className="switch-account"
          disabled={busy || (waiting && !!address)}
          onClick={() => (address ? void submit(true) : editEmail())}
        >
          {!address
            ? 'Enter email again'
            : waiting
              ? 'Resend available in ' + countdown
              : 'Email me another link'}
        </button>
      )}
      {registration && (
        <button
          className="switch-account signup-switch"
          type="button"
          disabled={busy}
          onClick={() => {
            setSignup(!signup)
            editEmail()
          }}
        >
          {signup ? 'Already registered? Sign in' : 'Create account'}
        </button>
      )}
      {!sent && (
        <a href={downloadPage() ? '/android?invite' : '/join'} className="switch-account">
          Have an invitation code?
        </a>
      )}
      {review && !sent && !signup && (
        <button
          type="button"
          className="switch-account"
          disabled={busy}
          onClick={() => {
            setShowDemo(true)
            setError('')
          }}
        >
          Reviewer demo
        </button>
      )}
      <div className="sign-in-note">
        <LockKeyhole size={17} />
        Use a trusted device. {android ? 'App' : 'Browser'} copies stay here after sign-out.
      </div>
    </form>
  )
}

export function HostedApp() {
  const [current, setCurrent] = useState<Session>()
  const [failedReturn, setFailedReturn] = useState(0)
  const [copy, setCopy] = useState<Copy>()
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [cleanup, setCleanup] = useState<string>()
  const [cleanupFailed, setCleanupFailed] = useState(false)
  const [offlineCleanupFailed, setOfflineCleanupFailed] = useState(false)
  const sequence = useRef(0)
  const lastTag = useRef<string | undefined>(undefined)
  const checkingExpiry = useRef(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const apply = useCallback((state?: Session) => {
    sequence.current++
    checkingExpiry.current = false
    const nextTag = state?.status === 'active' ? state.tag : undefined
    if (nextTag !== lastTag.current) {
      const requested = new URLSearchParams(location.search).get('account') === 'delete'
      setAccountOpen(!!nextTag && requested)
      if (nextTag && requested) window.history.replaceState(null, '', '/')
    }
    if (state && takeSignInReturn() && state.status === 'signed-out') setFailedReturn((n) => n + 1)
    if (state?.status === 'active') setFailedReturn(0)
    lastTag.current = nextTag
    // A live sibling tab can sign in while a demo is open. Leave all live
    // account cleanup, deletion markers and offline copies alone in the demo.
    if (inDemo()) {
      setSessionTag(nextTag)
      setDeleted(state?.status === 'signed-out' && !!state.deletedAccount)
      if (state?.status === 'signed-out') clearReminders()
      setCopy(undefined)
      setCurrent(state)
      setError('')
      return
    }
    if (state?.status === 'active') {
      const pending = pendingDeletion()
      if (pending && pending !== state.id) forgetDeletion(pending)
      setDeleted(false)
      setCleanup(undefined)
      setCleanupFailed(false)
    } else if (state?.status === 'signed-out') {
      if (state.deletedAccount) {
        const removed = removeBrowserPlan(state.deletedAccount)
        setDeleted(true)
        setCleanupFailed(!removed)
        setCleanup(removed ? undefined : state.deletedAccount)
      } else {
        const pending = pendingDeletion()
        setCleanup((prior) => pending ?? prior)
      }
    }
    setSessionTag(nextTag)
    if (state?.status === 'active' && (!state.membership || state.membership.status === 'member'))
      setOfflineCleanupFailed(!checkAccount(state.id, state.expires))
    else {
      // Confirmed deletion already includes the offline copy in its scoped retry.
      const deletedAccount = state?.status === 'signed-out' && state.deletedAccount
      setOfflineCleanupFailed(deletedAccount ? false : !forgetCopy())
      if (state) clearReminders()
    }
    setCopy(undefined)
    setCurrent(state)
    setError('')
  }, [])
  const refresh = useCallback(async () => {
    const request = ++sequence.current
    try {
      const next = await auth('session')
      if (request === sequence.current) {
        // Broadcast the transition once. Sibling tabs clear their tag before
        // rechecking, so repeated signed-out responses cannot cause a loop.
        const ended = (lastTag.current || checkingExpiry.current) && next?.status === 'signed-out'
        apply(next)
        if (ended && !inDemo()) channel.current?.postMessage('changed')
      }
    } catch (failure) {
      if (request !== sequence.current) return
      if (inDemo()) {
        setError('Couldn’t open the sample household. Reload to start again.')
        return
      }
      if (
        !navigator.onLine ||
        failure instanceof TypeError ||
        (failure instanceof DOMException && failure.name === 'TimeoutError')
      ) {
        setOfflineCleanupFailed(!retryOfflineRemoval())
        const stored = readCopy()
        if (stored) {
          setCopy(stored)
          return
        }
        setError('Offline · No saved cloud plan on this device. Reconnect to sign in.')
      } else setError('Couldn’t verify this session. Check your connection or the hosted sign-in setup.')
    }
  }, [apply])
  const enforce = useCallback(() => {
    if (!lastTag.current) return
    // Hide the planner immediately, retaining the transition for sibling tabs.
    apply()
    checkingExpiry.current = true
    void refresh()
  }, [apply, refresh])
  useEffect(() => {
    // A request can return 401 as soon as apply() sets the session tag,
    // before the active account's effects have run.
    window.addEventListener(recheck, enforce)
    window.addEventListener(returned, refresh)
    void refresh()
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('meal-tally.sign-in')
      channel.current.onmessage = () => {
        if (inDemo()) return
        apply()
        void refresh()
      }
    }
    return () => {
      window.removeEventListener(recheck, enforce)
      window.removeEventListener(returned, refresh)
      sequence.current++
      channel.current?.close()
      setSessionTag()
    }
  }, [apply, enforce, refresh])

  useEffect(() => {
    if (current) return
    const retry = () => void refresh()
    const cleared = (e: StorageEvent) => {
      if (!e.key || e.key === offlineKey) {
        setCopy(undefined)
        retry()
      }
    }
    const timer = copy
      ? window.setTimeout(
          () => {
            setOfflineCleanupFailed(!forgetCopy())
            setCopy(undefined)
            retry()
          },
          Math.max(0, copy.expires - Date.now()),
        )
      : undefined
    window.addEventListener('online', retry)
    window.addEventListener('storage', cleared)
    return () => {
      window.removeEventListener('online', retry)
      window.removeEventListener('storage', cleared)
      window.clearTimeout(timer)
    }
  }, [current, copy, refresh])
  const tag = current?.status === 'active' ? current.tag : undefined
  const expires = current?.status === 'active' ? current.expires : undefined
  useEffect(() => {
    if (!tag || !expires) return
    const resume = () => {
      if (!document.hidden) void refresh()
    }
    const timer = window.setTimeout(
      () => {
        if (lastTag.current === tag) enforce()
      },
      Math.max(0, expires - Date.now()),
    )
    const interval = window.setInterval(resume, 300000)
    window.addEventListener('pageshow', resume)
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(interval)
      window.removeEventListener('pageshow', resume)
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [tag, expires, enforce, refresh])

  const changed = (next: Session) => {
    apply(next)
    if (!inDemo()) channel.current?.postMessage('changed')
  }
  async function signOut() {
    setLeaving(true)
    try {
      const result = await auth('logout', {})
      if (result) {
        setAccountOpen(false)
        changed(result)
      }
    } catch {
      setError('Sign-out failed. Reconnect and try again before leaving this device.')
    } finally {
      setLeaving(false)
    }
  }
  const offlineWarning = offlineCleanupFailed && (
    <div className="access-message">
      <p role="alert">{cleanupWarning(android, true)}</p>
      <button className="secondary" onClick={() => setOfflineCleanupFailed(!retryOfflineRemoval())}>
        Retry offline cleanup
      </button>
    </div>
  )
  if (!current && copy)
    return (
      <OfflineView
        rows={copy.weeks}
        member={copy.member}
        savedAt={copy.savedAt}
        retry={() => void refresh()}
        remove={() => {
          const removed = forgetCopy(copy.account)
          setOfflineCleanupFailed(!removed)
          setCopy(undefined)
          setError(removed ? 'Offline copy removed. Reconnect to sign in.' : 'Reconnect to sign in.')
        }}
      />
    )
  if (current?.status === 'local') return <Planner />
  const download = downloadPage()
  if (current?.status === 'active')
    return (
      <>
        <div className="account-strip">
          <div className="wrap">
            <span>{inDemo() ? 'Demo · ' + current.email : current.email}</span>
            {current.registration && (
              <button className="account-open" onClick={() => setAccountOpen(true)}>
                Account
              </button>
            )}
            <button onClick={() => void signOut()} disabled={leaving}>
              <LogOut size={15} />
              {leaving ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
          {error && (
            <p className="wrap" role="alert">
              {error}
            </p>
          )}
        </div>
        {offlineWarning}
        {accountOpen && current.registration && (
          <AccountDialog
            key={current.tag + current.membership?.status}
            session={current}
            refresh={refresh}
            close={() => setAccountOpen(false)}
            left={() => {
              if (lastTag.current === current.tag) changed({ status: 'signed-out', registration: true })
            }}
            deleted={() => {
              if (lastTag.current === current.tag)
                changed({ status: 'signed-out', registration: true, deletedAccount: current.id })
              else removeBrowserPlan(current.id)
            }}
          />
        )}
        {download ? (
          <AndroidPage>
            <AndroidDownload key={current.tag} />
            {current.membership?.status === 'pending' && (
              <p className="muted">
                Your invitation is still pending. <a href="/">Review household sharing</a> when you’re ready.
              </p>
            )}
            <PrivacyLinks />
          </AndroidPage>
        ) : current.membership?.status === 'unlinked' ? (
          <Onboarding account={current.id} refresh={refresh} />
        ) : current.membership?.status === 'pending' ? (
          <main className="access">
            <section className="access-card">
              <Invitation
                key={current.tag + current.membership.id}
                canDecline={current.registration}
                pending={current.membership}
                refresh={refresh}
                changed={changed}
              />
            </section>
          </main>
        ) : (
          <Planner
            key={current.tag}
            account={current.id}
            access={current.membership}
            expires={current.expires}
          />
        )}
      </>
    )
  const signIn = (
    <>
      {deleted && (
        <p role="status" className="access-message">
          {inDemo()
            ? 'Sample account deleted. No real account was changed.'
            : 'Your Meal Tally account has been deleted.'}
        </p>
      )}
      {offlineWarning}
      {current?.status === 'signed-out' && cleanup && (
        <div className="access-message">
          <p role="alert">
            {cleanupFailed
              ? cleanupWarning(android, false)
              : android
                ? 'We couldn’t confirm an earlier request to delete this account. Signing out keeps the plan in this app. You can erase the app copy separately.'
                : 'We couldn’t confirm an earlier request to delete this account. Signing out keeps the plan on this browser. You can erase the browser copy separately.'}
          </p>
          <button
            className="secondary"
            onClick={() => {
              if (removeBrowserPlan(cleanup)) {
                setCleanup(undefined)
                setCleanupFailed(false)
                setOfflineCleanupFailed(false)
              } else setCleanupFailed(true)
            }}
          >
            {android ? 'Permanently erase this app copy' : 'Permanently erase this browser copy'}
          </button>
          {!deleted && (
            <button
              className="switch-account"
              onClick={() => {
                forgetDeletion(cleanup)
                setCleanup(undefined)
                setCleanupFailed(false)
              }}
            >
              {android ? 'Keep app copy' : 'Keep browser copy'}
            </button>
          )}
        </div>
      )}
      {!inDemo() && current && new URLSearchParams(location.search).get('account') === 'delete' && (
        <p className="access-message">
          Sign in to review account deletion. Then choose Account and Delete account.
        </p>
      )}
      {current && error && (
        <p role="alert" className="access-message">
          {error}
        </p>
      )}
      {inDemo() && current ? (
        <div className="access-message">
          <p>Demo ended. Start again with a fresh sample household.</p>
          <button className="primary" onClick={() => location.reload()}>
            Return to sign in
          </button>
        </div>
      ) : current ? (
        location.pathname === '/join' || (download && new URLSearchParams(location.search).has('invite')) ? (
          <Invitation refresh={refresh} changed={changed} installer={download} />
        ) : (
          <SignIn
            review={current.review && !cleanup && !download}
            refresh={refresh}
            registration={current.registration}
            resendAfter={current.resendAfter}
            pendingSignup={current.pendingSignup}
            failedReturn={failedReturn}
          />
        )
      ) : (
        <div className="access-message">
          {error ? (
            <>
              <p role="alert">{error}</p>
              <button
                className="primary"
                onClick={() => {
                  setError('')
                  void refresh()
                }}
              >
                Try again
              </button>
            </>
          ) : (
            <p role="status">Checking sign-in…</p>
          )}
        </div>
      )}
      <PrivacyLinks />
    </>
  )
  if (download) return <AndroidPage>{signIn}</AndroidPage>
  return (
    <main className="access">
      <section className="access-card">
        <div className="access-photo">
          <span>
            <img src="/bowl.svg" alt="" />
            Meal Tally
          </span>
        </div>
        {signIn}
      </section>
    </main>
  )
}
