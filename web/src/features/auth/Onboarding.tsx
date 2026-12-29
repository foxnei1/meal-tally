import { useEffect, useRef, useState } from 'react'
import { HousePlus, MailCheck, Trash2 } from 'lucide-react'
import { shopFetch, type Session } from './session'
import { inDemo } from './reviewMode'
import { PrivacyLink, PrivacyLinks } from './PrivacyLinks'
import { setup } from '../sync/accessClient'
import { forgetDeletion, rememberDeletion } from './browserPlan'

export function Onboarding({ account, refresh }: { account: string; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [checked, setChecked] = useState(false)
  async function start() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await setup({ action: 'create', consent: true })
      try {
        localStorage.setItem('meal-tally.sync.' + account, 'cloud')
      } catch {
        /* The session can still open the cloud plan. */
      }
      await refresh()
    } catch {
      setError(
        'Couldn’t confirm a new household. Refresh to check for an invitation or a plan you already created.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="access">
      <section className="access-card">
        <div className="access-photo">
          <span>
            <img src="/bowl.svg" alt="" />
            Meal Tally
          </span>
        </div>
        <div className="access-message">
          <span className="verified">
            <MailCheck size={17} />
            Email verified
          </span>
          <h1>Where will you plan meals?</h1>
          <p className="muted">
            Create a private cloud plan with sample meals. You’ll be the owner and can invite adults later.
            Your browser copy stays separate.
          </p>
          <button className="primary" onClick={() => void start()} disabled={busy}>
            <HousePlus size={18} />
            {busy ? 'Creating household…' : 'Create my household'}
          </button>
          <div className="join-existing">
            <h2>Joining someone else?</h2>
            <p className="muted">
              Ask the owner to invite the address above. Each account can belong to one household.
            </p>
            <button
              className="secondary"
              disabled={busy}
              onClick={async () => {
                setChecked(true)
                await refresh()
              }}
            >
              Check for invitation
            </button>
            {checked && (
              <p role="status">
                No invitation showing? Check the exact address with the owner, including dots and any +
                alias.
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="notice">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  )
}

type Active = Extract<Session, { status: 'active' }>
export function AccountDialog({
  session,
  close,
  left,
  deleted,
  refresh,
}: {
  session: Active
  close: () => void
  left: () => void
  deleted: () => void
  refresh: () => Promise<void>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<'delete' | 'leave'>()
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const member = session.membership?.status === 'member' ? session.membership : undefined
  const owner = member?.role === 'owner'
  const house = member?.house ?? null
  useEffect(() => {
    const el = ref.current!
    if (el.showModal) el.showModal()
    else el.setAttribute('open', '')
    return () => el.close?.()
  }, [])
  async function apply() {
    if (busy || !mode) return
    setBusy(true)
    setError('')
    try {
      if (mode === 'leave') {
        if (!house || owner) throw new Error()
        await setup({ action: 'leave', house })
        left()
        return
      }
      if (confirm !== 'DELETE') return
      if (!inDemo()) rememberDeletion(session.id)
      const reply = await shopFetch('/api/auth/delete', {
        method: 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'X-Meal-Tally': 'auth' },
        signal: AbortSignal.timeout(30000),
        body: JSON.stringify({ confirm, email: session.email, scope: member?.role ?? 'personal', house }),
      })
      if (!inDemo() && reply.status >= 400 && reply.status < 500) forgetDeletion(session.id)
      if (reply.status === 409) {
        setError(
          'Review household access first. Owners must remove other adult logins before deleting their household.',
        )
        return
      }
      if (reply.status === 403) {
        setError('Sign out and sign in again. Delete your account within ten minutes of signing in.')
        return
      }
      if (!reply.ok || (await reply.json()).status !== 'deleted') throw new Error()
      deleted()
    } catch {
      setError('Couldn’t confirm the change. Reconnect and check your account before trying again.')
      await refresh()
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="account-title"
      className="account-dialog"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="kicker">
        Meal Tally · {owner ? 'Household owner' : member ? 'Household adult' : 'Verified email'}
      </div>
      {inDemo() && <p role="note">Demo only. This affects the sample household and cannot change a real account.</p>}
      <h2 id="account-title">
        {mode === 'delete'
          ? 'Delete your account?'
          : mode === 'leave'
            ? 'Leave this household?'
            : 'Your account'}
      </h2>
      <strong>{session.email}</strong>
      {!mode ? (
        <>
          <p>
            {owner
              ? 'Open Sync settings → Household access in your cloud plan to link profiles, invite adults or remove access.'
              : member
                ? 'You can leave the household and use this login for another plan.'
                : 'You can create a private household or accept an invitation.'}
          </p>
          {member && !owner && (
            <button className="secondary" onClick={() => setMode('leave')}>
              Leave household
            </button>
          )}
          <button className="secondary danger-text" onClick={() => setMode('delete')}>
            <Trash2 size={17} /> Delete account
          </button>
          <PrivacyLinks planner={close} />
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void apply()
          }}
        >
          {mode === 'leave' ? (
            <p>
              You’ll sign out and lose access. Leaving or having your access removed keeps your profile,
              measurements and history visible in this household. Only you can be invited back to that
              profile until you delete your account or support verifies a request to release it. See{' '}
              <PrivacyLink topic="delete-account" planner={close}>how to request data removal</PrivacyLink>.
            </p>
          ) : owner ? (
            <p>
              Deleting your login permanently deletes your cloud household, saved weeks, recipes, shopping,
              logs and invitations. Remove other adult logins first. Save a copy from Backups before
              continuing.
            </p>
          ) : (
            <p>This permanently deletes your login and invitations and ends your household access.</p>
          )}
          {mode === 'delete' && (
            <>
              <p>
                In each household you joined as an adult, deletion removes your profile, personal logs
                and linked history, even if you left or were removed. Other members of those households
                keep their meals and records.{' '}
                See <PrivacyLink topic="delete-account" planner={close}>how to request data removal</PrivacyLink>.
              </p>
              <p>
                This also removes this account’s plan from this browser. We can’t recall downloads or
                independent copies on other devices. This cannot be undone. Sign in again first if it’s
                been over ten minutes.
              </p>
              <label>
                Type DELETE to confirm
                <input autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </label>
            </>
          )}
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <button
            className="primary danger"
            type="submit"
            disabled={busy || (mode === 'delete' && confirm !== 'DELETE')}
          >
            {busy
              ? 'Please wait…'
              : mode === 'delete'
                ? 'Permanently delete account'
                : 'Leave and sign out'}
          </button>
        </form>
      )}
      <button className="switch-account" disabled={busy} onClick={close}>
        {mode ? 'Cancel' : 'Done'}
      </button>
    </dialog>
  )
}
