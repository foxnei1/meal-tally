import { useState } from 'react'
import type { Review } from '../../app/cart'
import { money } from '../../app/pricing'

function readAmount(raw: string, units = false) {
  const text = raw.trim()
  if (!text) return null
  if (units) return /^\d{1,6}$/.test(text) ? Number(text) : NaN
  const dollars = text.replace(/^\$/, '')
  return /^(?:\d{1,6}(?:\.\d{0,2})?|\.\d{1,2})$/.test(dollars) ? Math.round(Number(dollars) * 100) : NaN
}

function difference(actual: number | null, estimate: number | null, units = false) {
  if (actual == null || estimate == null || !Number.isFinite(actual)) return ''
  const delta = actual - estimate
  if (!delta) return 'Match'
  return (units ? Math.abs(delta) : money(Math.abs(delta))) + (delta > 0 ? ' more' : ' less')
}

// Only the shopper can see the current checkout. Keep their entries in this dialog.
export function CartComparison({ review }: { review: Review }) {
  const [values, setValues] = useState({ units: '', regular: '', savings: '' })
  const units = readAmount(values.units, true)
  const regular = readAmount(values.regular)
  const savings = readAmount(values.savings.replace(/^\s*[-−]\s*/, ''))
  const tooMuch = regular != null && savings != null && savings > regular
  const total = regular != null && savings != null && !tooMuch ? regular - savings : null
  const fields = [
    ['units', 'Items', units],
    ['regular', 'Subtotal', regular],
    ['savings', 'Savings', savings],
  ] as const
  const comparable = review.valid
  return (
    <section className="cart-compare" aria-label="Compare checkout totals">
      <p className="k-note">
        Enter Kroger’s totals before tax and fees. Use 0 for no savings. Closing clears these fields.
      </p>
      <div className="comparison-grid">
        <b />
        <b>Meal Tally</b>
        <b>Kroger</b>
        {fields.map(([key, label, value]) => {
          const estimate = comparable ? review[key] : null
          const invalid = Number.isNaN(value) || (key === 'savings' && tooMuch)
          return (
            <label key={key}>
              <span>{label}</span>
              <b>{estimate == null ? '—' : key === 'units' ? estimate : money(estimate)}</b>
              <span>
                <input
                  aria-label={'Kroger ' + label.toLowerCase()}
                  inputMode={key === 'units' ? 'numeric' : 'decimal'}
                  autoComplete="off"
                  placeholder={key === 'units' ? 'Count' : '$0.00'}
                  value={values[key]}
                  aria-invalid={invalid}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                />
                <small>
                  {invalid
                    ? key === 'savings' && tooMuch
                      ? 'Above subtotal'
                      : key === 'units'
                        ? 'Whole items only'
                        : 'Check amount'
                    : difference(value, estimate, key === 'units')}
                </small>
              </span>
            </label>
          )
        })}
        <strong>Net total</strong>
        <strong>{comparable ? money(review.subtotal) : '—'}</strong>
        <strong aria-live="polite">
          {total != null && Number.isFinite(total) ? money(total) : '—'}
          <small>{difference(total, comparable ? review.subtotal : null)}</small>
        </strong>
      </div>
      <p className="k-note">
        {comparable
          ? 'Check quantities and discounts under Show All Items at Kroger.'
          : 'Select eligible packages to compare totals.'}
        {comparable && review.regular == null && ' Some regular prices are unavailable.'}
        {review.excluded.length > 0 &&
          ' ' +
            review.excluded.length +
            (review.excluded.length === 1 ? ' ingredient excluded.' : ' ingredients excluded.')}
      </p>
    </section>
  )
}
