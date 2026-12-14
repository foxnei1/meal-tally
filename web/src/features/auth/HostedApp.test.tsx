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
