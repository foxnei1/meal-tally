import { useState } from 'react'
import { UsersRound } from 'lucide-react'
import { auth, type Access, type Session } from './session'
import { join, sharing, setup } from '../sync/accessClient'

export function Invitation({
  pending,
  installer = false,
  canDecline,
  refresh,
  changed,
}: {
  installer?: boolean
  canDecline?: boolean
  pending?: Extract<Access, { status: 'pending' }>
  refresh: () => Promise<void>
  changed: (session: Session) => void
}) {
  const destination = installer ? '/android' : '/'
  const [email, setEmail] = useState('')
  const [token, setToken] = useState('')
  const [declining, setDeclining] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (pending) {
        if (!agreed) return
        await join(pending.id)
        await refresh()
      } else {
        const session = await auth('invite', { email, token })
        if (!session || session.status !== 'active') throw new Error()
        history.replaceState(null, '', destination)
        changed(session)
      }
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'Error' && e.message
          ? e.message
          : 'Couldn’t verify the invitation. Refresh and try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {pending ? (
        <>
          <h1>Join this household?</h1>
          <p className="muted">
            <strong>{pending.owner}</strong> invited you to share a plan in Meal Tally.
          </p>
          <p className="muted">{sharing}</p>
          <label className="access-consent">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> I’m an
            adult and agree to share this information with the household.
          </label>
          <p className="sign-in-note">
            Invitation expires {new Date(pending.expires).toLocaleDateString()}. Sign out above to decide
            later.
          </p>
        </>
      ) : (
        <>
          {installer ? <h2>Sign in with your invitation</h2> : <h1>Review your invitation</h1>}
          <p className="muted">
            Use the exact email and one-time code in your invitation. You can review what’s shared before
            joining.
          </p>
          <label>
            Email address
            <input
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Invitation code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="[0-9]{6,10}"
              maxLength={10}
              value={token}
              onChange={(e) => setToken(e.target.value.trim())}
            />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy || (!!pending && !agreed)}>
        <UsersRound size={18} />
        {busy ? 'Please wait…' : pending ? 'Join household' : installer ? 'Sign in to download' : 'Review invitation'}
      </button>
      {pending && canDecline && (
        <>
          {declining && (
            <p className="muted">
              Declining frees this adult profile. You can create your own household or ask for another
              invitation.
            </p>
          )}
          <button
            type="button"
            className="switch-account"
            disabled={busy}
            onClick={async () => {
              if (!declining) {
                setDeclining(true)
                return
              }
              setBusy(true)
              try {
                await setup({ action: 'decline', id: pending.id })
                await refresh()
              } catch {
                setError('Couldn’t decline this invitation. Refresh and try again.')
              } finally {
                setBusy(false)
              }
            }}
          >
            {declining ? 'Confirm decline' : 'Decline invitation'}
          </button>
        </>
      )}
      {!pending && (
        <>
          <p className="sign-in-note">Code expired? Ask the household owner to resend it.</p>
          <a className="switch-account" href={destination}>
            Already joined? Sign in
          </a>
        </>
      )}
    </form>
  )
}
