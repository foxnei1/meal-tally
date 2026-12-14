import { useEffect, useRef, useState } from 'react'
import { offerFor, quoteKey, shop, type Product } from '../../app/pricing'
import { kroger, usePrices, problem } from './PriceContext'

const minute = 60_000
const idleAfter = 6 * minute
const soon = 20_000

// Watch only the matches contributing to the current basket or swap. Never keep
// a hidden tab or a grocery list left open overnight polling the store.
export function useMatchedPrices(view: string, ingredients: string[]) {
  const { pricing, quotes, remember, clearDisplay } = usePrices()
  const current = useRef({ pricing, quotes, remember })
  const trigger = useRef<(force?: boolean) => void>(undefined)
  const [busy, setBusy] = useState(false)
  const [offline, setOffline] = useState(!navigator.onLine)
  const [message, setMessage] = useState('')
  const storeKey = shop(pricing)
  const matches = [
    ...new Set(
      ingredients.flatMap((id) => {
        const item = offerFor(pricing, id)
        return item?.source === 'kroger' ? [item.product] : []
      }),
    ),
  ]
    .sort()
    .join(',')

  useEffect(() => {
    current.current = { pricing, quotes, remember }
    trigger.current?.()
  }, [pricing, quotes, remember])

  useEffect(() => () => clearDisplay(), [view, storeKey, clearDisplay])
  useEffect(() => {
    setMessage('')
    setBusy(false)
    setOffline(!navigator.onLine)
    if (!matches) return
    const ids = matches.split(',')
    const controller = new AbortController()
    const { signal } = controller
    const retry = new Map<string, number>()
    let activeAt = Date.now()
    const readyAt = activeAt + 250
    let timer: number | undefined
    let running = false
    let failures = 0

    function due(id: string) {
      const { pricing, quotes } = current.current
      const item = quotes[quoteKey(pricing, id)]
      // A short cache lifetime must not cause an immediate fetch loop.
      return Math.max(item ? item.expires - soon : 0, retry.get(id) ?? 0)
    }
    function schedule(force = false) {
      if (signal.aborted || running) return
      window.clearTimeout(timer)
      if (document.hidden || !navigator.onLine || (!force && Date.now() - activeAt > idleAfter)) return
      const delay = force ? 0 : Math.max(0, Math.max(readyAt, Math.min(...ids.map(due))) - Date.now())
      timer = window.setTimeout(() => void check(force), delay)
    }
    async function check(force: boolean) {
      if (
        signal.aborted ||
        running ||
        document.hidden ||
        !navigator.onLine ||
        (!force && Date.now() - activeAt > idleAfter)
      )
        return
      const queue = force ? ids.slice() : ids.filter((id) => due(id) <= Date.now())
      if (!queue.length) return schedule()
      const { pricing } = current.current
      const items: Product[] = []
      const checked: string[] = []
      let error = ''
      running = true
      setBusy(true)
      async function worker() {
        while (queue.length && !signal.aborted && !error && !document.hidden && navigator.onLine) {
          const id = queue.shift()!
          try {
            const result = await kroger.product(pricing.store, pricing.method, id, signal)
            const item = result.products.find((p) => p.id === id && p.expires > Date.now())
            if (item) items.push(item)
            checked.push(id)
            retry.set(id, Date.now() + (item ? 30_000 : 5 * minute))
          } catch (e) {
            error = problem(e)
          }
        }
      }
      await Promise.all([worker(), worker(), worker()])
      if (signal.aborted) return
      failures = error ? failures + 1 : 0
      if (error) {
        const wait = Math.min(5 * minute, minute * 2 ** (failures - 1))
        for (const id of ids) if (!checked.includes(id)) retry.set(id, Date.now() + wait)
      }
      // A failed request never erases another product's valid price. An actual
      // empty result, however, invalidates that product at this store.
      if (checked.length) current.current.remember(pricing, items, checked)
      const count = checked.length - items.length
      setMessage(
        error
          ? error + ' Saved matches will retry automatically.'
          : 'Checked at ' +
              new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) +
              '.' +
              (count ? ' ' + count + ' unavailable at this store.' : ''),
      )
      running = false
      setBusy(false)
      schedule()
    }
    function wake() {
      const wasIdle = Date.now() - activeAt > idleAfter
      activeAt = Date.now()
      if (wasIdle) schedule()
    }
    function resume() {
      activeAt = Date.now()
      schedule()
    }
    function online() {
      setOffline(false)
      retry.clear()
      resume()
    }
    function disconnected() {
      setOffline(true)
      window.clearTimeout(timer)
    }
    trigger.current = schedule
    window.addEventListener('online', online)
    window.addEventListener('offline', disconnected)
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    const events = ['pointerdown', 'keydown', 'scroll', 'pointermove']
    for (const event of events) document.addEventListener(event, wake, { passive: true, capture: true })
    schedule()
    return () => {
      trigger.current = undefined
      controller.abort()
      window.clearTimeout(timer)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', disconnected)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
      for (const event of events) document.removeEventListener(event, wake, true)
    }
  }, [matches, storeKey, view])
  return { hasMatches: !!matches, busy, offline, message, refresh: () => trigger.current?.(true) }
}
