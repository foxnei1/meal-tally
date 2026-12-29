import type { CartSession, CartItem } from '../../../server/cart-contract'
import { android } from '../../native/notifications'
import { shopFetch } from '../auth/session'

type Result = CartSession & { rejected?: boolean }
async function request<T>(action: string, body?: unknown): Promise<T> {
  const r = await shopFetch('/api/kroger/cart/' + action, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(32000),
    headers: { 'X-Meal-Tally': 'cart', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw new Error('Use the local Meal Tally server to connect Kroger.')
  const data = await r.json()
  if (!r.ok) throw new Error(data.error || 'Unable to reach Kroger.')
  return data
}
export const cartClient = {
  status: () => request<Result>('status'),
  start: () => request<{ url: string }>('start', android ? { android: true } : {}),
  disconnect: () => request<Result>('disconnect', {}),
  another: () => request<Result>('another', {}),
  add: (intent: string, items: CartItem[]) => request<Result>('add', { intent, items }),
}
