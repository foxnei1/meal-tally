import { useState } from 'react'
import { Check, Search, Trash2 } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { food } from '../../app/sample'
import { purchase, quantity } from '../../app/kitchen'
import {
  dollars,
  effectivePrice,
  linePrice,
  money,
  offerFor,
  priceText,
  quoteKey,
  priceSize,
  sizeChoices,
  type PriceSize,
  units,
  updateOffer,
  validatePrices,
  type Product,
  type Offer,
  type Unit,
} from '../../app/pricing'
import type { Food, Grocery } from '../../domain/nutrition/types'
import { storageMessage } from '../../data/localStorageRepository'
import { kroger, usePrices, problem } from './PriceContext'

export function productStatus(item: Product) {
  if (!item.available) return 'Unavailable for this method'
  if (item.stock === 'TEMPORARILY_OUT_OF_STOCK') return 'Out of stock'
  return 'Price unavailable'
}
export function ItemEditor({ id, row, close }: { id: string; row: Grocery; close: () => void }) {
  const { pricing: p, save, quotes, remember } = usePrices()
  const existing = offerFor(p, id)
  const name = food(id).name
  const f: Food = food(id)
  const { form, unit: base } = purchase(id, row)
  const looseProduce = f.aisle === 'Produce' && base === 'g' && !f.pack
  const [manual, setManual] = useState(p.store === 'manual' || existing?.source === 'manual')
  const [term, setTerm] = useState(name)
  const [items, setItems] = useState<Product[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [label, setLabel] = useState(existing?.source === 'manual' ? existing.label : '')
  const [price, setPrice] = useState(existing?.source === 'manual' ? priceText(existing.price) : '')
  const [selected, setSelected] = useState(existing?.source === 'kroger' ? existing.product : '')
  const product = selected ? quotes[quoteKey(p, selected)] : undefined
  const [expanded, setExpanded] = useState(false)
  const [custom, setCustom] = useState<PriceSize>(
    existing?.source === 'manual'
      ? existing
      : {
          size: String(f.pack ?? 1),
          unit: looseProduce ? 'lb' : units(id)[0],
          basis: f.pack || base === 'each' || base === 'slice' ? 'pack' : 'bulk',
        },
  )
  const [match, setMatch] = useState<PriceSize>(
    existing?.source === 'kroger' ? existing : { size: '', unit: units(id)[0], basis: 'pack' },
  )
  const { size, unit, basis, estimated } = manual ? custom : match
  const showInputs = manual || expanded
  function change(value: Partial<PriceSize>) {
    const set = manual ? setCustom : setMatch
    set((prev) => ({ ...prev, estimated: false, ...value }))
    setError('')
  }
  const choices = sizeChoices(id, manual ? undefined : product)
  async function search() {
    setError('')
    setItems(undefined)
    setBusy(true)
    try {
      if (term.trim().length < 2 || term.trim().split(/\s+/).length > 8)
        throw new Error('Search with at least two characters and up to eight words.')
      const result = await kroger.search(p.store, p.method, term.trim())
      setItems(result.products)
    } catch (e) {
      setError(problem(e))
    } finally {
      setBusy(false)
    }
  }
  function pick(item: Product) {
    setError('')
    remember(p, [item])
    setItems(undefined)
    const suggestion =
      selected === item.id && match.size
        ? match
        : existing?.source === 'kroger' && existing.product === item.id
          ? existing
          : priceSize(id, item)
    setSelected(item.id)
    setMatch(suggestion ?? { size: '', unit: units(id)[0], basis: 'pack' })
    setExpanded(!suggestion)
  }
  function offer(): Offer {
    if (!/^\d{1,5}(\.\d{1,3})?$/.test(size) || !Number(size))
      throw new Error('Enter a positive amount with up to three decimal places.')
    if ((unit === 'each' || unit === 'slice') && !Number.isInteger(Number(size)))
      throw new Error('Enter a whole number of items.')
    const measure = { size, unit, basis, ...(estimated ? { estimated: true } : {}) }
    if (manual) return { source: 'manual', price: dollars(price), label: label.trim(), ...measure }
    if (!selected) throw new Error('Select a product from the Kroger results.')
    return { source: 'kroger', product: selected, ...measure }
  }
  function preview() {
    try {
      const next = updateOffer(p, id, offer())
      const line = linePrice(id, row, next, quotes)
      if (!line) return
      return { buy: purchase(id, row, next).buy, cost: line.amount, count: line.count }
    } catch {
      return
    }
  }
  function apply(remove = false) {
    try {
      const next = updateOffer(p, id, remove ? undefined : offer())
      validatePrices(next)
      save(next, close)
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  const estimate = preview()
  const rate = product ? effectivePrice(product, p.promo) : null
  const perUnit =
    unit === 'each'
      ? (id === 'banana' ? 'banana' : id === 'egg' ? 'egg' : id === 'pita' ? 'pita' : 'item') +
        (size === '1' ? '' : 's')
      : unit === 'slice' && size !== '1'
        ? 'slices'
        : unit
  const sizeText = size + ' ' + perUnit
  const piece = !manual && product?.size.match(/^1\s*(each|ct|ea)$/i)
  const purchaseName = piece ? (id === 'avocado' ? 'avocado' : id === 'lemon' ? 'lemon' : 'piece') : 'pack'
  const per =
    basis === 'pack'
      ? sizeText + (piece ? ' per piece' : ' per pack')
      : unit === 'lb' && size === '1'
        ? 'Priced by the pound'
        : 'Price covers ' + sizeText
  const isYield = form === 'cooked' || form === 'drained'
  const sizeQuestion = isYield
    ? 'How much ' + form + ' food does one package give you?'
    : base === 'slice'
      ? 'How many slices are in one loaf?'
      : base === 'each'
        ? 'How many are in one pack?'
        : 'How much is in one package?'
  return (
    <Modal label={'Price for ' + name} close={close}>
      <section className="price-modal">
        <div className="kicker">Household purchase</div>
        <h2>{name}</h2>
        <p className="muted">
          Need {quantity(row.required, base)} · {form}
        </p>
        {p.store !== 'manual' && (
          <div className="price-switch">
            <button
              aria-pressed={!manual}
              onClick={() => {
                setManual(false)
                setError('')
              }}
            >
              Kroger
            </button>
            <button
              aria-pressed={manual}
              onClick={() => {
                setManual(true)
                setError('')
              }}
            >
              Manual price
            </button>
          </div>
        )}
        {manual ? (
          <label className="field">
            Product or brand (optional)
            <input
              value={label}
              maxLength={72}
              placeholder="My usual product"
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
        ) : (
          <>
            <form
              className="price-search"
              onSubmit={(e) => {
                e.preventDefault()
                void search()
              }}
            >
              <label className="field">
                Search Kroger · {p.store}
                <input
                  type="search"
                  value={term}
                  maxLength={80}
                  onChange={(e) => setTerm(e.target.value)}
                />
              </label>
              <button className="k-button" disabled={busy}>
                <Search size={16} />
                {busy ? 'Looking…' : 'Search'}
              </button>
            </form>
            {items && (
              <div className="store-picks" role="group" aria-label="Product matches">
                {items.map((item) => {
                  const price = effectivePrice(item, p.promo)
                  return (
                    <button
                      key={item.id}
                      disabled={!price}
                      aria-pressed={selected === item.id}
                      onClick={() => pick(item)}
                    >
                      <span>
                        <strong>{item.title}</strong>
                        <small>
                          {[
                            item.soldBy === 'weight' ? 'By the pound' : item.size,
                            item.aisle && 'Aisle ' + item.aisle,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                      <span>
                        {price ? money(price) : productStatus(item)}
                        {price && price === item.promo && price !== item.regular ? (
                          <small>Promo{item.regular ? ' · Reg. ' + money(item.regular) : ''}</small>
                        ) : null}
                      </span>
                    </button>
                  )
                })}
                {!items.length && (
                  <p className="muted">No matches here. Try another term or use a manual price.</p>
                )}
              </div>
            )}
            {selected && (
              <div className="chosen-product">
                <strong>{product?.title ?? 'Saved product · ' + selected}</strong>
                <p>
                  {product
                    ? [
                        product.size,
                        rate
                          ? money(rate) + (product.soldBy === 'weight' ? ' per lb' : '')
                          : productStatus(product),
                        rate && rate === product.promo ? 'Promo' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : 'We’ll check the price automatically.'}
                </p>
                {!expanded && (
                  <div className="size-summary">
                    <div>
                      <strong>
                        {estimated ? 'Estimated size · ' : ''}
                        {per}
                      </strong>
                      {estimated && (
                        <small>
                          {id === 'banana' && basis === 'bulk'
                            ? 'About four bananas per pound.'
                            : 'Adjust if the usable amount differs.'}
                        </small>
                      )}
                    </div>
                    <button className="size-edit" onClick={() => setExpanded(true)}>
                      Adjust size
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {(manual || selected) && (
          <>
            {showInputs && (
              <>
                {!manual && <p className="size-question">{sizeQuestion}</p>}
                {choices.length > 0 && (
                  <div className="size-choices">
                    {choices.map(({ label, value }) => (
                      <button
                        key={label}
                        aria-pressed={size === value.size && unit === value.unit && basis === value.basis}
                        onClick={() => {
                          change(value)
                          if (!manual) setExpanded(false)
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="price-switch">
                  <button aria-pressed={basis === 'pack'} onClick={() => change({ basis: 'pack' })}>
                    Whole packs
                  </button>
                  <button aria-pressed={basis === 'bulk'} onClick={() => change({ basis: 'bulk' })}>
                    By amount
                  </button>
                </div>
                {manual && (
                  <label className="field">
                    {basis === 'pack' ? 'Price per pack ($)' : 'Price for this amount ($)'}
                    <input
                      value={price}
                      inputMode="decimal"
                      maxLength={9}
                      placeholder="0.00"
                      onChange={(e) => setPrice(e.target.value)}
                    />
                  </label>
                )}
                <div className="price-fields">
                  <label className="field">
                    {basis === 'pack' ? 'Usable size per pack' : 'Amount per price'}
                    <input
                      inputMode="decimal"
                      maxLength={9}
                      value={size}
                      onChange={(e) => change({ size: e.target.value })}
                      placeholder="Enter amount"
                    />
                  </label>
                  <label className="field">
                    Unit
                    <select value={unit} onChange={(e) => change({ unit: e.target.value as Unit })}>
                      {units(id).map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="k-note">
                  {isYield
                    ? 'Use the ' + form + ' amount per package. The net weight can be different.'
                    : basis === 'pack'
                      ? 'We round up to whole packs for your household.'
                      : 'Enter the quantity covered by the price.'}
                </p>
              </>
            )}
            {estimate && (
              <div className="estimate-row">
                <span>
                  {basis === 'pack'
                    ? estimate.count +
                      ' ' +
                      purchaseName +
                      (estimate.count === 1 ? '' : 's') +
                      ' · ' +
                      quantity(estimate.buy, base)
                    : unit === 'lb'
                      ? 'Buy ' +
                        Number(estimate.count * Number(size)).toLocaleString('en-US', {
                          maximumFractionDigits: 2,
                        }) +
                        ' lb'
                      : 'Buy ' + quantity(estimate.buy, base)}
                </span>
                <strong>
                  {estimate.cost != null
                    ? money(estimate.cost)
                    : product
                      ? productStatus(product)
                      : 'Check on save'}
                </strong>
              </div>
            )}
            {!manual && (
              <p className="k-note">
                We’ll remember this size for future weeks. Your portions stay the same.
              </p>
            )}
          </>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="price-actions">
          {existing ? (
            <button className="secondary" onClick={() => apply(true)}>
              <Trash2 size={16} />
              Remove
            </button>
          ) : (
            <button className="secondary" onClick={close}>
              Cancel
            </button>
          )}
          <button
            className="primary"
            disabled={busy || (!manual && (!selected || !size))}
            onClick={() => apply()}
          >
            {manual ? 'Save price' : 'Save match'} <Check size={18} />
          </button>
        </div>
      </section>
    </Modal>
  )
}
