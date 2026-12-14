import { lazy, Suspense, useState } from 'react'
import { RotateCw, Settings2, Wallet, Tag, ShoppingCart } from 'lucide-react'
import type { PlannedWeek } from '../../app/calendar'
import { basket, methods, money } from '../../app/pricing'
import { usePrices } from './PriceContext'
import { useMatchedPrices } from './useMatchedPrices'
import { productStatus } from './ItemEditor'
import { StoreEditor } from './StoreEditor'
import './pricing.css'
import './cart.css'
const CartReview = lazy(async () => ({ default: (await import('./CartReview')).CartReview }))

type Estimate = ReturnType<typeof basket>
export function Budget({
  data,
  estimate,
  checked,
  missing,
  showMissing,
}: {
  data: PlannedWeek
  estimate: Estimate
  checked: Record<string, unknown>
  missing: boolean
  showMissing: (v: boolean) => void
}) {
  const { pricing: p } = usePrices()
  const [editing, setEditing] = useState(false)
  const [cart, setCart] = useState<'review' | 'compare' | null>(null)
  const { busy, offline, message, refresh, hasMatches } = useMatchedPrices(
    data.week.week_start,
    Object.keys(data.groceries),
  )
  const { known, total, complete, budget, subtotal, lines } = estimate
  const left = Object.entries(lines).reduce(
    (n, [id, line]) => n + (checked[id] ? 0 : (line?.amount ?? 0)),
    0,
  )
  const over = budget != null && subtotal > budget
  return (
    <section
      className={'panel grocery-budget kitchen-screen' + (over ? ' over' : '')}
      aria-label="Weekly grocery budget"
    >
      <div className="budget-amount">
        <span className="wallet">
          <Wallet size={23} />
        </span>
        <div>
          <div className="kicker">
            {complete ? 'Estimated total' : known ? 'Priced subtotal' : 'Weekly estimate'}
          </div>
          <strong>{known ? money(subtotal) : '—'}</strong>
          {budget != null && <span> / {money(budget)}</span>}
          <p>
            {known} of {total} priced{known > 0 ? ' · ' + money(left) + ' unchecked' : ''}
          </p>
        </div>
      </div>
      <div className="budget-detail">
        <b>{p.store === 'manual' ? p.name : 'Kroger · ' + p.store + ' · ' + methods[p.method]}</b>
        {budget != null ? (
          <>
            <progress max={budget} value={Math.min(subtotal, budget)} aria-label="Budget used" />
            <p>
              {over
                ? (complete ? '' : 'At least ') + money(subtotal - budget) + ' over budget'
                : complete
                  ? money(budget - subtotal) + ' left in budget'
                  : money(budget - subtotal) + ' left before unpriced items'}
            </p>
          </>
        ) : (
          <p>
            {known
              ? 'Set a weekly limit to track spending.'
              : 'Add prices beside items to estimate your shop.'}
          </p>
        )}
      </div>
      <div className="budget-buttons">
        {p.store !== 'manual' && (
          <button type="button" className="k-button kroger-cart" onClick={() => setCart('review')}>
            <ShoppingCart size={16} />
            Review Kroger cart
          </button>
        )}
        {p.store !== 'manual' && hasMatches && (
          <button className="k-button" onClick={() => setCart('compare')}>
            Compare with Kroger
          </button>
        )}
        <button className="k-button" onClick={() => setEditing(true)}>
          <Settings2 size={17} />
          Store &amp; budget
        </button>
        {hasMatches && (
          <button className="k-button" disabled={busy || offline} onClick={refresh}>
            <RotateCw size={16} />
            {busy ? 'Checking…' : 'Refresh prices'}
          </button>
        )}
        {(!complete || missing) && (
          <button className="unpriced" aria-pressed={missing} onClick={() => showMissing(!missing)}>
            {missing ? 'Show all prices' : 'Show unpriced (' + (total - known) + ')'}
          </button>
        )}
      </div>
      {(message || p.store !== 'manual') && (
        <p role="status" className="k-note price-foot">
          {hasMatches &&
            (offline
              ? 'Offline. Saved matches will update when you reconnect.'
              : 'Prices update automatically. ' + message)}{' '}
          Estimates exclude fees and taxes.
        </p>
      )}
      {editing && <StoreEditor start={data.week.week_start} close={() => setEditing(false)} />}
      {cart && (
        <Suspense fallback={<p role="status">Opening cart…</p>}>
          <CartReview
            data={data}
            checked={checked}
            compareOnly={cart === 'compare'}
            close={() => setCart(null)}
          />
        </Suspense>
      )}
    </section>
  )
}
export function PriceButton({
  name,
  line,
  open,
}: {
  name: string
  line: Estimate['lines'][string]
  open: () => void
}) {
  const offer = line?.offer
  const hint = offer?.source === 'manual' ? offer.label : line?.live?.title
  return (
    <button
      className="line-price kitchen-screen"
      onClick={open}
      aria-label={'Price for ' + name}
      title={hint || 'Set product and package size'}
    >
      {line?.amount != null ? (
        <>
          <b>{money(line.amount)}</b>
          <small>
            {line.sale
              ? 'Promo'
              : offer?.estimated
                ? 'Est. size'
                : offer?.source === 'kroger'
                  ? 'Kroger'
                  : 'Manual'}
          </small>
        </>
      ) : offer ? (
        <small>{line?.live ? productStatus(line.live) : 'Awaiting price'}</small>
      ) : (
        <>
          <Tag size={14} /> Price
        </>
      )}
    </button>
  )
}
export function SwapCost({ before, after }: { before: PlannedWeek; after: PlannedWeek }) {
  const { pricing, quotes } = usePrices()
  useMatchedPrices('swap-' + before.week.week_start, [
    ...Object.keys(before.groceries),
    ...Object.keys(after.groceries),
  ])
  const a = basket(before, pricing, quotes),
    b = basket(after, pricing, quotes)
  if (!a.known && !b.known) return null
  const diff = b.subtotal - a.subtotal
  return (
    <div className="swap-cost">
      <b>{a.complete && b.complete ? 'Weekly estimate' : 'Priced items only'}</b>
      <p>
        {a.known ? money(a.subtotal) : '—'} → {b.known ? money(b.subtotal) : '—'}
      </p>
      {a.complete && b.complete ? (
        <small>
          {!diff ? 'No cost change' : money(Math.abs(diff)) + (diff > 0 ? ' more' : ' less')}
          {b.budget !== null
            ? ' · ' +
              money(Math.abs(b.budget - b.subtotal)) +
              (b.budget >= b.subtotal ? ' under budget' : ' over budget')
            : ''}
        </small>
      ) : (
        <small>
          {a.known}/{a.total} → {b.known}/{b.total} items priced. Add missing prices to compare totals.
        </small>
      )}
    </div>
  )
}
