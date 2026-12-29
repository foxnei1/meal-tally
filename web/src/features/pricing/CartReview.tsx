import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ExternalLink, Minus, Plus, ShoppingCart } from 'lucide-react'
import { Modal } from '../../components/Modal'
import type { CartSession } from '../../../server/cart-contract'
import type { PlannedWeek } from '../../app/calendar'
import { cartReview, type Edits, type Modality } from '../../app/cart'
import { methods, money } from '../../app/pricing'
import { CartComparison } from './CartComparison'
import { usePrices } from './PriceContext'
import { cartClient } from './cartClient'
import { android } from '../../native/notifications'

const cartLink = 'https://www.kroger.com/cart'
type Props = {
  data: PlannedWeek
  checked: Record<string, unknown>
  close: () => void
  compareOnly?: boolean
}
export function CartReview({ data, checked, close, compareOnly = false }: Props) {
  const { pricing, quotes } = usePrices()
  const [comparing, setComparing] = useState(compareOnly)
  const [method, setMethod] = useState<Modality>(pricing.method === 'delivery' ? 'DELIVERY' : 'PICKUP')
  const [edits, setEdits] = useState<Edits>({})
  const [approved, setApproved] = useState('')
  const [session, setSession] = useState<CartSession>()
  const [authLink, setAuthLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [submittedHere, setSubmittedHere] = useState(false)
  const sending = useRef(false)
  const build = () => cartReview(data, pricing, quotes, checked, method, edits)
  const review = build()
  const status = session?.status
  const complete = !comparing && (status === 'added' || status === 'uncertain')
  const connected = status === 'connected'
  const pending = status === 'pending'
  const confirm = !!approved && connected
  const changed = confirm && approved !== review.signature
  const count = review.selected.length
  const products = count + (count === 1 ? ' product' : ' products')
  const methodName = method === 'DELIVERY' ? 'Delivery' : 'Pickup'
  const warnings = review.selected.filter((r) => r.warning).length
  useEffect(() => {
    if (comparing) return
    if (status && status !== 'pending' && status !== 'sending') return
    let ignore = false
    let timer: number | undefined
    async function poll() {
      try {
        const result = await cartClient.status()
        if (ignore) return
        setError('')
        setSession(result)
        if (result.status === 'pending' || result.status === 'sending')
          timer = window.setTimeout(poll, 1500)
        else setAuthLink('')
      } catch (e) {
        if (!ignore) setError(e instanceof Error ? e.message : 'Could not check sign-in.')
        if (!ignore && (status === 'pending' || status === 'sending')) timer = window.setTimeout(poll, 5000)
      }
    }
    void poll()
    return () => {
      ignore = true
      window.clearTimeout(timer)
    }
  }, [status, comparing])

  function edit(upc: string, change: Edits[string]) {
    setEdits((old) => ({ ...old, [upc]: { ...old[upc], ...change } }))
  }
  async function connect() {
    setBusy(true)
    setError('')
    const tab = android ? null : window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    try {
      const result = await cartClient.start()
      setAuthLink(result.url)
      setSession({ status: 'pending' })
      if (tab) tab.location.replace(result.url)
      else if (android) window.location.assign(result.url)
    } catch (e) {
      tab?.close()
      setError(e instanceof Error ? e.message : 'Could not start sign-in.')
    } finally {
      setBusy(false)
    }
  }
  async function reset(action: 'disconnect' | 'another') {
    setBusy(true)
    setApproved('')
    setSubmittedHere(false)
    setError('')
    try {
      setSession(await cartClient[action]())
      setAuthLink('')
    } catch {
      setError('Could not update this connection. Close the review and try again.')
    } finally {
      setBusy(false)
    }
  }
  async function add() {
    if (!session?.intent || sending.current || !confirm) return
    const latest = build()
    if (!latest.valid || latest.signature !== approved) {
      setApproved('')
      setError('The products or prices changed. Review the updated list first.')
      return
    }
    sending.current = true
    setSubmittedHere(true)
    setBusy(true)
    setError('')
    try {
      const result = await cartClient.add(session.intent, latest.items)
      setSession(result)
      if (result.rejected)
        setError('Kroger rejected the request. Check your products and quantities before trying again.')
      if (result.status === 'signed-out')
        setError('Your connection expired. Connect Kroger and review the list again.')
    } catch {
      setSession({ status: 'uncertain' })
    } finally {
      setApproved('')
      sending.current = false
      setBusy(false)
    }
  }
  const actionLocked = busy || status === 'sending'
  const extras = review.excluded
  const otherItems = extras.length > 0 && (
    <details className="cart-extras">
      <summary>Handle separately ({extras.length})</summary>
      {extras.map((row) => (
        <div key={row.name}>
          <strong>
            {row.name} · {row.amount}
          </strong>
          <small>{row.reason}</small>
        </div>
      ))}
    </details>
  )
  return (
    <Modal label={comparing ? 'Compare with Kroger' : 'Review Kroger cart'} close={close}>
      <section className="price-modal cart-review">
        <div className="kicker">
          {complete && !submittedHere ? 'Previous cart request' : 'Week of ' + data.week.week_start}
        </div>
        <h2>
          {comparing
            ? 'Compare with Kroger'
            : complete
              ? status === 'added'
                ? 'Added to Kroger'
                : 'Check your Kroger cart'
              : confirm
                ? 'Confirm items'
                : 'Review Kroger cart'}
        </h2>
        {complete ? (
          <>
            <p role="status">
              {status === 'added'
                ? 'Kroger accepted your items. Review the store, substitutions and final prices before checkout.'
                : 'We couldn’t confirm whether Kroger added the items. Check your cart before sending anything again.'}
            </p>
            <p className="k-note">Your Meal Tally checklist is unchanged. No order has been placed.</p>
            {submittedHere && otherItems}
            <a className="primary cart-visit" href={cartLink} target="_blank" rel="noreferrer">
              Open Kroger cart <ExternalLink size={16} />
            </a>
            <button className="cart-link" onClick={() => setComparing(true)} disabled={busy}>
              Compare with Kroger
            </button>
            <button className="cart-link" disabled={busy} onClick={() => void reset('another')}>
              I checked my cart · Review another list
            </button>
            <button className="cart-link" disabled={busy} onClick={() => void reset('disconnect')}>
              Disconnect Kroger
            </button>
          </>
        ) : (
          <>
            {comparing && (
              <p className="k-note">
                Using current prices for unchecked groceries.{' '}
                {submittedHere
                  ? 'Your selections from this review are included.'
                  : 'Previous cart edits aren’t saved.'}{' '}
                Changes here won’t change your cart or plan.
              </p>
            )}
            {!confirm && (
              <div className="price-switch" role="group" aria-label="Cart method">
                {(['PICKUP', 'DELIVERY'] as const).map((mode) => (
                  <button
                    disabled={actionLocked}
                    key={mode}
                    aria-pressed={method === mode}
                    onClick={() => setMethod(mode)}
                  >
                    {mode === 'PICKUP' ? 'Pickup' : 'Delivery'}
                  </button>
                ))}
              </div>
            )}
            <div className="cart-total">
              <div>
                <strong>
                  {products} · {review.units} {review.units === 1 ? 'item' : 'items'} · {methodName}
                </strong>
                <small>
                  {methods[pricing.method]} prices · Store {pricing.store}
                </small>
                {review.savings != null && review.savings > 0 && (
                  <small>{money(review.savings)} in advertised savings included</small>
                )}
                {review.potential > 0 && <small>Up to {money(review.potential)} in promos excluded</small>}
              </div>
              <strong>{review.valid ? money(review.subtotal) : '—'}</strong>
            </div>
            {comparing && <CartComparison review={review} />}
            {(!comparing || review.onHand > 0) && (
              <p className="k-note">
                {comparing
                  ? ''
                  : confirm
                    ? 'Review additions to your existing Kroger cart. Already there? Adding again increases the quantity.'
                    : 'Uncheck anything you have at home. Changes here only affect the cart.'}
                {!confirm && review.onHand > 0
                  ? ' ' + review.onHand + ' checked off your grocery list and skipped.'
                  : ''}
              </p>
            )}
            {warnings > 0 && (
              <p className="cart-warning" role="status">
                Check quantities for {warnings} {warnings === 1 ? 'product' : 'products'} below.
              </p>
            )}
            <div
              className={comparing ? 'comparison-rows' : 'cart-rows'}
              key={confirm ? 'review' : 'select'}
              role="group"
              aria-label="Cart products"
              tabIndex={0}
            >
              {(confirm ? review.selected : review.rows).map((row) => {
                const name = row.names.join(' + ')
                return (
                  <div className={'cart-item' + (row.include ? '' : ' skipped')} key={row.upc}>
                    <label>
                      {!confirm && (
                        <input
                          type="checkbox"
                          checked={row.include}
                          disabled={actionLocked}
                          aria-label={'Include ' + name}
                          onChange={(e) => edit(row.upc, { skip: !e.target.checked })}
                        />
                      )}
                      <span>
                        <strong>{name}</strong>
                        <small>{row.title}</small>
                        <small>
                          {[
                            row.size,
                            money(row.price) + ' each',
                            row.estimated ? 'Estimated size' : '',
                            row.regular != null && row.price < row.regular
                              ? 'Promo · normally ' + money(row.regular)
                              : row.promo != null && row.promo < row.price
                                ? money(row.promo) + ' promo available'
                                : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                        {row.include && row.detail && <small>{row.detail}</small>}
                        {row.include && row.warning && (
                          <small className="cart-warning">{row.warning}</small>
                        )}
                      </span>
                    </label>
                    <div className="cart-numbers">
                      {confirm ? (
                        <span>× {row.quantity}</span>
                      ) : (
                        <div className="cart-steps">
                          <button
                            disabled={actionLocked || row.quantity <= 1 || !row.include}
                            aria-label={'Decrease ' + name}
                            onClick={() => edit(row.upc, { quantity: row.quantity - 1 })}
                          >
                            <Minus size={15} />
                          </button>
                          <b>{row.quantity}</b>
                          <button
                            disabled={actionLocked || row.quantity >= 999 || !row.include}
                            aria-label={'Increase ' + name}
                            onClick={() => edit(row.upc, { quantity: row.quantity + 1 })}
                          >
                            <Plus size={15} />
                          </button>
                        </div>
                      )}
                      <strong>{row.include ? money(row.price * row.quantity) : 'Skipped'}</strong>
                    </div>
                  </div>
                )
              })}
            </div>
            {!review.rows.length && (
              <p className="k-note">
                No eligible packages yet. Check the items below or match a product from Groceries.
              </p>
            )}
            {!confirm && otherItems}
            {comparing ? (
              <div className="price-actions">
                <a className="cart-link" href={cartLink} target="_blank" rel="noreferrer">
                  Open Kroger cart <ExternalLink size={14} />
                </a>
                <button className="secondary" onClick={compareOnly ? close : () => setComparing(false)}>
                  {compareOnly ? 'Done' : 'Back'}
                </button>
              </div>
            ) : (
              <>
                {changed && (
                  <p className="notice" role="alert">
                    Prices or products changed. Go back to review the latest list.
                  </p>
                )}
                <p className="k-note">
                  Confirm your store and final price on Kroger.{' '}
                  {confirm
                    ? 'This adds items only. You’ll check out on Kroger.'
                    : 'Your saved matches and shopping method stay the same.'}
                </p>
                {pending && (
                  <p className="notice" role="status">
                    Finish signing in on Kroger, then return here.{' '}
                    {authLink && (
                      <a href={authLink} target="_blank" rel="noreferrer">
                        Open sign-in
                      </a>
                    )}
                  </p>
                )}
                {(pending || status === 'failed') && (
                  <details className="cart-extras">
                    <summary>Sign-in help</summary>
                    <p>
                      If Kroger reports a redirect mismatch, the app owner can add this exact Web Redirect
                      URL in{' '}
                      <a href="https://developer.kroger.com/manage/apps" target="_blank" rel="noreferrer">
                        Kroger Developers
                      </a>
                      .
                    </p>
                    <code>{window.location.origin}/api/kroger/cart/callback</code>
                  </details>
                )}
                {status === 'sending' && <p role="status">Waiting for Kroger…</p>}
                {status === 'denied' && (
                  <p className="notice">Kroger access was declined. Your cart is unchanged.</p>
                )}
                {status === 'failed' && (
                  <p className="notice">
                    Kroger sign-in failed. Check the app’s Cart API and redirect settings.
                  </p>
                )}
                {status === 'unconfigured' && (
                  <p className="notice">Kroger cart access hasn’t been set up on this server.</p>
                )}
                {connected && !confirm && (
                  <div className="cart-account">
                    <span>
                      <Check size={15} /> Kroger connected
                    </span>
                    <button className="cart-link" disabled={busy} onClick={() => void reset('disconnect')}>
                      Disconnect
                    </button>
                  </div>
                )}
                <div className="price-actions">
                  {confirm ? (
                    <button className="secondary" disabled={busy} onClick={() => setApproved('')}>
                      <ChevronLeft size={16} /> Back
                    </button>
                  ) : pending ? (
                    <button className="secondary" disabled={busy} onClick={() => void reset('disconnect')}>
                      Cancel sign-in
                    </button>
                  ) : (
                    <button className="secondary" onClick={close}>
                      Cancel
                    </button>
                  )}
                  {connected ? (
                    <button
                      className="primary"
                      disabled={busy || changed || !review.valid}
                      onClick={() => (confirm ? void add() : setApproved(review.signature))}
                    >
                      {busy ? 'Sending…' : confirm ? 'Add to Kroger cart' : 'Review ' + products}{' '}
                      <ShoppingCart size={16} />
                    </button>
                  ) : (
                    status &&
                    !pending &&
                    status !== 'sending' &&
                    status !== 'unconfigured' && (
                      <button className="primary" disabled={busy} onClick={() => void connect()}>
                        {busy ? 'Connecting…' : 'Connect Kroger'} <ExternalLink size={16} />
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </>
        )}
        {!comparing && error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
      </section>
    </Modal>
  )
}
