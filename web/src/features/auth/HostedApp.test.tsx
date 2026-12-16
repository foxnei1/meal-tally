// @vitest-environment jsdom
import { afterEach, it, expect, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { Invitation } from './Invitation'
import userEvent from '@testing-library/user-event'
import { HostedApp } from './HostedApp'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('requires consent before joining and keeps the plan hidden during review', async () => {
  const u = userEvent.setup()
  const id = '33333333-3333-4333-8333-333333333333'
  const send = vi.fn().mockResolvedValue(Response.json({ status: 'joined' }))
  const refresh = vi.fn()
  vi.stubGlobal('fetch', send)
  render(
    <Invitation
      pending={{ id, owner: 'alex@example.test', expires: '2027-02-01', status: 'pending' }}
      refresh={refresh}
      changed={vi.fn()}
    />,
  )
  expect(screen.getByText(/weigh-ins and food logs/)).toBeTruthy()
  await u.click(button('Join household'))
  expect(send).not.toHaveBeenCalled()
  await u.click(screen.getByRole('checkbox'))
  await u.click(button('Join household'))
  expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ action: 'join', consent: true, id })
  expect(refresh).toHaveBeenCalledTimes(1)
})

function mount(resendAfter?: number) {
  const sent: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session') return Response.json({ status: 'signed-out', resendAfter })
    if (url !== '/api/auth/link') throw new Error()
    sent.push(JSON.parse(String(init.body)).email)
    return Response.json({ status: 'sent' })
  })
  render(<HostedApp />)
  return sent
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })

it('shows the submitted address, permits a correction immediately and never resends on a status check', async () => {
  const user = userEvent.setup()
  const sent = mount()
  const field = await screen.findByLabelText('Email address')
  await user.type(field, 'Alex+wrong@example.test')
  await user.click(button('Email me a link'))
  expect(screen.getByText('alex+wrong@example.test')).toBeTruthy()
  expect((button(/Resend available/) as HTMLButtonElement).disabled).toBe(true)
  await user.click(button('Check sign-in status'))
  expect(sent).toEqual(['alex+wrong@example.test'])
  await user.click(button('Change email'))
  const edit = screen.getByLabelText('Email address')
  fireEvent.change(edit, { target: { value: 'ALEX+wrong@example.test' } })
  expect((button(/Try again in/) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(edit, { target: { value: 'alex@example.test' } })
  await user.click(button('Email me a link'))
  expect(sent).toEqual(['alex+wrong@example.test', 'alex@example.test'])
  expect(screen.getByText('alex@example.test')).toBeTruthy()
  expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('example.test')
})

it('explains dotted Gmail addresses before submitting and does not rewrite them', async () => {
  const sent = mount()
  const user = userEvent.setup()
  const field = await screen.findByLabelText('Email address')
  fireEvent.change(field, { target: { value: 'demo.person@gmail.com' } })
  expect(screen.getByText(/Gmail ignores dots/)).toBeTruthy()
  expect(sent).toEqual([])
  await user.click(button('Email me a link'))
  expect(sent).toEqual(['demo.person@gmail.com'])
})

it('lets a returning browser enter an address without restoring private email or sending on reload', async () => {
  const sent = mount(0)
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Enter email again' }))
  expect((screen.getByLabelText('Email address') as HTMLInputElement).value).toBe('')
  expect(sent).toEqual([])
})

it('offers explicit signup without turning a mistyped sign-in into registration', async () => {
  const u = userEvent.setup()
  const mails: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session') return Response.json({ status: 'signed-out', registration: true })
    mails.push(JSON.parse(String(init.body)))
    return Response.json({ status: 'sent' })
  })
  render(<HostedApp />)
  fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: 'new@example.test' } })
  await u.click(button('Email me a link'))
  await u.click(button('Create account'))
  await u.click(button('Send verification link'))
  expect(mails).toEqual([{ email: 'new@example.test' }, { email: 'new@example.test', signup: true }])
  expect(screen.getByText(/Use the confirmation link/)).toBeTruthy()
})
const verified = {
  status: 'active',
  email: 'new@example.test',
  id: '22222222-2222-4222-8222-222222222222',
  tag: 'a'.repeat(43),
  expires: Date.now() + 3600000,
  registration: true,
}
it('waits for an explicit household choice and lets a verified adult decline a pending invitation', async () => {
  const u = userEvent.setup()
  let pending = true
  const inv = '33333333-3333-4333-8333-333333333333'
  const changes: unknown[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json({
        ...verified,
        membership: pending
          ? { status: 'pending', id: inv, owner: 'owner@example.test', expires: '2027-05-01' }
          : { status: 'unlinked' },
      })
    const body = JSON.parse(String(init.body))
    changes.push(body)
    pending = false
    return Response.json({ status: body.action === 'create' ? 'created' : 'declined' })
  })
  render(<HostedApp />)
  await u.click(await screen.findByRole('button', { name: 'Decline invitation' }))
  expect(changes).toEqual([])
  await u.click(button('Confirm decline'))
  const create = await screen.findByRole('button', { name: 'Create my household' })
  expect(changes).toEqual([{ action: 'decline', id: inv }])
  await u.click(create)
  expect(changes[1]).toEqual({ action: 'create', consent: true })
  localStorage.clear()
})
it('requires typed deletion confirmation and removes only browser data for that account', async () => {
  const u = userEvent.setup()
  const key = 'meal-tally.household.' + verified.id
  localStorage.setItem(key, 'test')
  localStorage.setItem('meal-tally.household', 'other plan')
  const commands: unknown[] = []
  let deleted = false
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/auth/session')
      return Response.json(
        deleted
          ? { status: 'signed-out', registration: true }
          : { ...verified, membership: { status: 'unlinked' } },
      )
    commands.push(JSON.parse(String(init.body)))
    deleted = true
    return Response.json({ status: 'deleted' })
  })
  render(<HostedApp />)
  await u.click(await screen.findByRole('button', { name: 'Account' }))
  await u.click(button('Delete account'))
  expect((button('Permanently delete account') as HTMLButtonElement).disabled).toBe(true)
  expect(commands).toEqual([])
  await u.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
  await u.click(button('Permanently delete account'))
  expect(await screen.findByRole('button', { name: 'Create account' })).toBeTruthy()
  expect(commands).toEqual([{ scope: 'personal', house: null, confirm: 'DELETE', email: verified.email }])
  expect(localStorage.getItem(key)).toBeNull()
  expect(localStorage.getItem('meal-tally.household')).toBe('other plan')
  localStorage.clear()
})
