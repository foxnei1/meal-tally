// Internal only. The database checks the invitation before any Auth side effect.
// Never return a provider response, administrative key, or session token.
export async function delivery(
  input: { email: string; invitation: string | null },
  project: string,
  key: string,
  send: typeof fetch = fetch,
) {
  const { email, invitation } = input
  if (
    !key || !email || typeof email !== 'string' || email.length > 254 ||
    (invitation !== null && !/^[a-f0-9-]{36}$/.test(invitation))
  ) throw new Error()
  const post = (path: string, payload: unknown) =>
    send(project + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(7500),
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  async function check() {
    const result = await post('/rest/v1/rpc/meal_delivery', { address: email, invitation })
    if (!result.ok) throw new Error()
    return result.json()
  }
  const recipient = await check()
  if (!invitation) {
    return recipient.status === 'eligible' && recipient.id
      ? { status: 'eligible', id: recipient.id }
      : { status: 'denied' }
  }
  if (recipient.status !== 'eligible' && recipient.status !== 'provision') return { status: 'denied' }
  const redirect = '?redirect_to=' +
    encodeURIComponent('https://meal-tally.turntally-family.workers.dev/join')
  // Deliver a join code to a previously confirmed account. New addresses use an Auth invitation.
  if (recipient.status === 'eligible') {
    const user = await send(project + '/auth/v1/admin/users/' + recipient.id, {
      headers: { apikey: key, Authorization: 'Bearer ' + key },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!user.ok) throw new Error()
    const account = await user.json()
    if (account.id !== recipient.id || account.email?.toLowerCase() !== email) throw new Error()
    if (account.email_confirmed_at) {
      const mail = await post('/auth/v1/otp' + redirect, { email, create_user: false })
      return { status: mail.ok ? 'sent' : 'failed' }
    }
  }
  const mail = await post('/auth/v1/invite' + redirect, { email })
  if (!mail.ok) return { status: 'failed' }
  const bound = await check()
  return { status: bound.status === 'eligible' && bound.id === (await mail.json()).id ? 'sent' : 'failed' }
}

// Called only through the authenticated Worker bridge. Resolve the subject from
// the current user's bearer credential before making the administrative call.
export async function removeAccount(
  input: { action: string; access: string },
  project: string,
  key: string,
  send: typeof fetch = fetch,
) {
  const denied = { status: 'denied' }
  if (!key || input.action !== 'delete' || typeof input.access !== 'string' ||
    !input.access || Object.keys(input).length !== 2) return denied
  const user = await send(project + '/auth/v1/user', {
    headers: { apikey: key, Authorization: 'Bearer ' + input.access },
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  })
  if (!user.ok) return denied
  const identity = await user.json()
  if (!identity?.email_confirmed_at || identity.is_anonymous ||
    typeof identity.id !== 'string' || !/^[a-f0-9-]{36}$/.test(identity.id)) return denied
  const deletion = await send(project + '/auth/v1/admin/users/' + identity.id, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ should_soft_delete: false }),
    redirect: 'error',
    signal: AbortSignal.timeout(7500),
  })
  if (!deletion.ok) throw new Error('Account deletion failed')
  return { status: 'deleted' }
}
