import { useEffect, useState } from 'react'
import { inDemo } from '../auth/reviewMode'
import { Check, MapPin, Search } from 'lucide-react'
import { Modal } from '../../components/Modal'
import { dollars, methods, priceText, type Method, type Location } from '../../app/pricing'
import { storageMessage } from '../../data/localStorageRepository'
import { kroger, problem, usePrices } from './PriceContext'

function Stores({ selected, pick }: { selected: string; pick: (id: string) => void }) {
  const [zip, setZip] = useState('')
  const [stores, setStores] = useState<Location[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [connection, setConnection] = useState<{ configured: boolean; hosted?: boolean }>()
  useEffect(() => {
    let current = true
    kroger
      .status()
      .then((res) => {
        if (current) setConnection(res)
      })
      .catch((e) => {
        if (current) setError(problem(e))
      })
    return () => {
      current = false
    }
  }, [])
  async function find() {
    setError('')
    if (!/^\d{5}$/.test(zip.trim())) {
      setError('Enter a five-digit ZIP code.')
      return
    }
    setBusy(true)
    setStores(undefined)
    try {
      setStores((await kroger.locations(zip.trim())).locations)
    } catch (e) {
      setError(problem(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {selected && (
        <p className="chosen-store">
          <MapPin size={16} />
          Selected store · {selected}
        </p>
      )}
      {connection?.configured === false ? (
        <div className="notice" role="status">
          <strong>Connect Kroger</strong>
          <p>
            {connection.hosted
              ? 'Check the Kroger credentials in Supabase Edge Function Secrets.'
              : 'Set up the pricing connection on the local Meal Tally server and restart it.'}{' '}
            You can use manual prices now.
          </p>
        </div>
      ) : connection?.configured ? (
        <>
          {connection.hosted && (
            <p className="k-note">Store and product searches go through Meal Tally’s Supabase function.</p>
          )}
          <form
            className="price-search"
            onSubmit={(e) => {
              e.preventDefault()
              void find()
            }}
          >
            <label className="field">
              ZIP code
              <input
                inputMode="numeric"
                maxLength={5}
                placeholder="5 digits"
                value={zip}
                onChange={(e) => setZip(e.target.value)}
              />
            </label>
            <button className="k-button" disabled={busy}>
              <Search size={17} />
              {busy ? 'Searching…' : 'Find stores'}
            </button>
          </form>
        </>
      ) : !error ? (
        <p className="muted">Checking connection…</p>
      ) : null}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {stores && (
        <div className="store-picks" aria-label="Nearby stores" role="group">
          {stores.map((s) => (
            <button key={s.id} aria-pressed={s.id === selected} onClick={() => pick(s.id)}>
              <span>
                <strong>{s.name}</strong>
                <small>
                  {s.address} · {s.id}
                </small>
              </span>
              {s.id === selected ? <Check size={19} /> : <MapPin size={17} />}
            </button>
          ))}
          {!stores.length && <p className="muted">No stores nearby. Try a different ZIP code.</p>}
        </div>
      )}
    </>
  )
}
export function StoreEditor({ start, close }: { start: string; close: () => void }) {
  const { pricing: p, save } = usePrices()
  const [manual, setManual] = useState(p.store === 'manual')
  const [store, setStore] = useState(p.store === 'manual' ? '' : p.store)
  const [name, setName] = useState(p.name)
  const [method, setMethod] = useState(p.method)
  const [promo, setPromo] = useState(p.promo)
  const [standard, setStandard] = useState(priceText(p.budget))
  const [special, setSpecial] = useState(priceText(p.weeks[start]))
  const [error, setError] = useState('')
  function apply() {
    try {
      if (!manual && !store) throw new Error('Select a Kroger store or switch to manual pricing.')
      if (manual && !name.trim()) throw new Error('Enter a store name.')
      const weeks = { ...p.weeks }
      if (special.trim()) weeks[start] = dollars(special)
      else delete weeks[start]
      save(
        {
          ...p,
          store: manual ? 'manual' : store,
          name: name.trim() || p.name,
          method,
          promo,
          budget: standard.trim() ? dollars(standard) : null,
          weeks,
        },
        close,
      )
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  return (
    <Modal label="Store and budget" close={close}>
      <section className="price-modal">
        <div className="kicker">Grocery settings</div>
        <h2>Store &amp; budget</h2>
        <p className="muted">
          Set a usual weekly budget or a different amount for this week. Leave an amount blank to clear it.
        </p>
        <div className="price-fields">
          <label className="field">
            Weekly budget ($)
            <input
              inputMode="decimal"
              placeholder="Optional"
              value={standard}
              onChange={(e) => setStandard(e.target.value)}
            />
          </label>
          <label className="field">
            Week of {start} ($)
            <input
              inputMode="decimal"
              placeholder="Optional"
              value={special}
              onChange={(e) => setSpecial(e.target.value)}
            />
          </label>
        </div>
        <h3>Preferred store</h3>
        <div className="price-switch">
          <button
            aria-pressed={manual}
            onClick={() => {
              setManual(true)
              setError('')
            }}
          >
            My store
          </button>
          <button
            aria-pressed={!manual}
            onClick={() => {
              setManual(false)
              setError('')
            }}
          >
            Kroger
          </button>
        </div>
        {manual ? (
          <>
            <label className="field">
              Store name
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </label>
            <p className="k-note">
              Enter prices from your store or a receipt. Renaming this store keeps its manual prices.
            </p>
          </>
        ) : (
          <>
            <Stores selected={store} pick={setStore} />
            <label className="field">
              Shopping method
              <select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
                {Object.entries(methods).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="promo-choice">
              <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} />
              Use lower advertised promo prices when available
            </label>
            <p className="k-note">
              {inDemo()
                ? 'Demo store. Try ZIP 43001. Searches and prices are simulated on this device.'
                : 'Each store and shopping method keeps separate matches. Kroger receives your ZIP for store lookup, then your store, shopping method and product searches. Discounts may require membership.'}
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <div className="price-actions">
          <button className="secondary" onClick={close}>
            Cancel
          </button>
          <button className="primary" onClick={apply}>
            Save settings <Check size={17} />
          </button>
        </div>
      </section>
    </Modal>
  )
}
