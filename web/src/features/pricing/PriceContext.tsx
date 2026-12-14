import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { shopFetch } from '../auth/session'
import {
  defaultPricing,
  quoteKey,
  type Pricing,
  type Quotes,
  type Product,
  type Location,
  type Method,
} from '../../app/pricing'

async function request<T>(
  action: string,
  params: Record<string, string> = {},
  signal?: AbortSignal,
): Promise<T> {
  const response = await shopFetch('/api/kroger/' + action + '?' + new URLSearchParams(params), {
    headers: { 'X-Meal-Tally': 'pricing' },
    signal,
    cache: 'no-store',
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw new Error('Kroger needs the local Meal Tally server. Manual pricing is available here.')
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Kroger is unavailable.')
  return data
}
export const kroger = {
  status: () => request<{ configured: boolean; hosted?: boolean }>('status'),
  locations: (zip: string) => request<{ locations: Location[] }>('locations', { zip }),
  search: (store: string, method: Method, term: string) =>
    request<{ products: Product[] }>('search', { store, method, term }),
  product: (store: string, method: Method, id: string, signal: AbortSignal) =>
    request<{ products: Product[] }>('product', { store, method, id }, signal),
}
export const problem = (e: unknown) =>
  e instanceof Error && e.name === 'Error'
    ? e.message
    : 'Unable to reach Kroger. Check the connection or use a manual price.'
type State = {
  clearDisplay: () => void
  pricing: Pricing
  quotes: Quotes
  save: (value: Pricing, done: () => void) => void
  remember: (shop: Pricing, products: Product[], replace?: string[]) => void
}
const Context = createContext<State | null>(null)
export function PriceProvider({
  pricing = defaultPricing,
  save,
  children,
}: {
  pricing?: Pricing
  save: State['save']
  children: ReactNode
}) {
  const [quotes, setQuotes] = useState<Quotes>({})
  const clearDisplay = useCallback(
    () =>
      setQuotes((previous) =>
        Object.values(previous).some((item) => item.displayOnly)
          ? Object.fromEntries(Object.entries(previous).filter(([, item]) => !item.displayOnly))
          : previous,
      ),
    [],
  )
  useEffect(() => {
    const expiry = Math.min(...Object.values(quotes).map((q) => q.expires))
    if (!Number.isFinite(expiry)) return
    const timeout = window.setTimeout(
      () =>
        setQuotes((prev) =>
          Object.fromEntries(Object.entries(prev).filter(([, q]) => q.expires > Date.now())),
        ),
      Math.max(0, expiry - Date.now() + 5),
    )
    return () => window.clearTimeout(timeout)
  }, [quotes])
  const remember = useCallback((p: Pricing, products: Product[], replace: string[] = []) => {
    setQuotes((prev) => {
      const next = { ...prev }
      for (const id of replace) delete next[quoteKey(p, id)]
      for (const product of products) next[quoteKey(p, product.id)] = product
      return next
    })
  }, [])
  return (
    <Context.Provider value={{ pricing, quotes, save, remember, clearDisplay }}>
      {children}
    </Context.Provider>
  )
}
export function usePrices() {
  const state = useContext(Context)
  if (!state) throw new Error('Missing price provider')
  return state
}
