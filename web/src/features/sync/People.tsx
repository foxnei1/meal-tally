import { useEffect, useState } from 'react'
import { inDemo } from '../auth/reviewMode'
import { Mail, UserRound, UsersRound } from 'lucide-react'
import type { Home } from '../../app/household'
import { manage, reservationNotice, sharing, type Roster } from './accessClient'

type Choice = { id: string; email: string; action: 'cancel' | 'remove' }
const message = (e: unknown) =>
  e instanceof Error && e.name === 'Error' && e.message
    ? e.message
    : 'Couldn’t confirm the change. Refresh the list to check.'

export function People({ home, linked }: { home: Home; linked: (profile: string) => void }) {
  const [data, setData] = useState<Roster>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [choice, setChoice] = useState<Choice>()
  const [email, setEmail] = useState('')
  const [profile, setProfile] = useState('')
  const [mine, setMine] = useState('')
  const [invite, setInvite] = useState(false)
  const [link, setLink] = useState(false)
  useEffect(() => {
    let active = true
    manage({ action: 'list' })
      .then((list) => {
        if (active) setData(list)
      })
      .catch((e) => {
        if (active) setError(message(e))
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [])
  async function run(command: Parameters<typeof manage>[0]) {
    if (busy) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      const result = await manage(command)
      setData(result)
      setChoice(undefined)
      setInvite(false)
      setLink(false)
      setEmail('')
      setProfile('')
      setMine('')
      if (command.action === 'link') {
        linked(command.profile)
        setNote('Your next visit will start on this profile.')
      }
      if (command.action === 'invite' || command.action === 'resend') {
        if (result.delivered)
          setNote(
            inDemo()
              ? 'Simulated invitation. No email was sent.'
              : 'Invitation sent. They’ll need to confirm before joining.',
          )
        else
          setError(
            'The invitation is pending. We couldn’t confirm delivery. Check the address and wait a minute before resending.',
          )
      }
      if (command.action === 'remove') setNote('Access removed. Their profile and history are still here.')
      if (command.action === 'cancel') setNote('Invitation canceled.')
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  const owner = data?.members.find((x) => x.role === 'owner')
  const available = Object.entries(home.profiles).filter(
    ([id]) => ![...(data?.members ?? []), ...(data?.pending ?? [])].some((p) => p.profile === id),
  )
  const departed = data?.departed ?? []
  const invitees = departed.length ? available.filter(([id]) => departed.includes(id)) : available
  const linkable = available.filter(([id]) => !departed.includes(id))
  const options = (link ? linkable : invitees).map(([id, p]) => (
    <option value={id} key={id}>
      {p.name}
    </option>
  ))
  return (
    <div className="people">
      <h2>Household access</h2>
      {!!departed.length && !error && <p className="notice">{reservationNotice}</p>}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {note && (
        <p className="people-note" role="status">
          {note}
        </p>
      )}
      {busy && <p role="status">{data ? 'Saving…' : 'Loading access…'}</p>}
      {choice ? (
        <div className="sync-preview">
          <strong>
            {choice.action === 'remove' ? 'Remove access for' : 'Cancel invitation for'} {choice.email}?
          </strong>
          <p>
            {choice.action === 'remove'
              ? 'They’ll lose access. Their records stay here. Only they can be invited back until their data is removed. Contact support if you need help. Downloads cannot be recalled.'
              : 'They won’t be able to join with this invitation.'}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => void run({ action: choice.action, id: choice.id })}
          >
            {choice.action === 'remove' ? 'Remove access' : 'Cancel invitation'}
          </button>
          <button className="secondary" disabled={busy} onClick={() => setChoice(undefined)}>
            Go back
          </button>
        </div>
      ) : invite || link ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(link ? { action: 'link', profile: mine } : { action: 'invite', email, profile })
          }}
        >
          <h3>{link ? 'My starting profile' : 'Invite an adult'}</h3>
          {!link && (
            <>
              <p>{sharing}</p>
              {inDemo() && (
                <p>
                  Use adult@example.test to invite the original adult back. For a new profile, use
                  guest@example.test while both adults are still members.
                </p>
              )}
              <label>
                Email address
                <input
                  type="email"
                  required
                  maxLength={254}
                  placeholder="name@example.com"
                  autoComplete="off"
                  autoCapitalize="none"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <p className="sync-foot">Use their exact spelling, including dots and any + alias.</p>
            </>
          )}
          <label>
            {link ? 'Your adult profile' : 'Their adult profile'}
            <select
              required
              value={link ? mine : profile}
              onChange={(e) => (link ? setMine : setProfile)(e.target.value)}
            >
              <option value="">Choose a profile</option>
              {options}
            </select>
          </label>
          <p>
            {link
              ? 'Your plan will open on this adult’s meals and progress. The household menu lead stays the same.'
              : inDemo()
                ? 'This sample invitation expires when the demo ends.'
                : 'This invitation lasts seven days. The selected profile will open first when they sign in.'}
          </p>
          <button className="primary" disabled={busy || !(link ? mine : email && profile)}>
            {link ? 'Use this profile' : 'Send invitation'}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setInvite(false)
              setLink(false)
              setError('')
            }}
          >
            Go back
          </button>
        </form>
      ) : (
        <>
          {data && (
            <>
              <p>
                Adults share the cloud plan and progress history. Only you can invite or remove people and
                restore backups.
              </p>
              {data.members.map((person) => (
                <div key={person.id} className="people-row">
                  <UserRound size={18} />
                  <div>
                    <strong>
                      {person.profile ? home.profiles[person.profile]?.name : 'Choose a profile'} ·{' '}
                      {person.role === 'owner' ? 'Owner' : 'Adult'}
                    </strong>
                    <small>{person.email}</small>
                  </div>
                  {person.role === 'owner' ? (
                    linkable.length > 0 && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          setLink(true)
                          setNote('')
                        }}
                      >
                        {owner?.profile ? 'Change' : 'Link'}
                      </button>
                    )
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() => setChoice({ action: 'remove', id: person.id, email: person.email })}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {!!data.pending.length && <h3>Pending invitations</h3>}
              {data.pending.map((person) => (
                <div key={person.id} className="people-row">
                  <Mail size={18} />
                  <div>
                    <strong>{home.profiles[person.profile]?.name}</strong>
                    <small>{person.email}</small>
                    <small>Expires {new Date(person.expires).toLocaleDateString()}</small>
                  </div>
                  <div className="invite-actions">
                    <button disabled={busy} onClick={() => void run({ action: 'resend', id: person.id })}>
                      Resend code
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => setChoice({ action: 'cancel', id: person.id, email: person.email })}
                    >
                      Cancel invite
                    </button>
                  </div>
                </div>
              ))}
              {invitees.length > 0 ? (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setInvite(true)
                    setNote('')
                    setError('')
                  }}
                >
                  <UsersRound size={17} /> Invite an adult
                </button>
              ) : departed.length ? (
                <p>Check pending invitations for the returning adult.</p>
              ) : (
                <p>
                  Add another adult plan in Household to invite someone else. Children and family portions
                  don’t need logins.
                </p>
              )}
            </>
          )}
          <button className="secondary" disabled={busy} onClick={() => void run({ action: 'list' })}>
            Refresh list
          </button>
        </>
      )}
    </div>
  )
}
