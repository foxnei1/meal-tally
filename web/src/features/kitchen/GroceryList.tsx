import { useState } from 'react'
import {
  Apple,
  Beef,
  Milk,
  Wheat,
  Amphora,
  Check,
  ClipboardCopy,
  Search,
  ShoppingBasket,
  ChevronDown,
  X,
} from 'lucide-react'
import type { PlannedWeek } from '../../app/calendar'
import type { Home } from '../../app/household'
import {
  aisles,
  checkedFor,
  groceryMarkdown,
  itemRows,
  quantity,
  toggleItem,
  type Shopping,
} from '../../app/kitchen'
import { food } from '../../app/sample'
import { Waves } from '../../components/PageShell'
import { storageMessage } from '../../data/localStorageRepository'
import { Print } from './Actions'
import { basket, money } from '../../app/pricing'
import { usePrices } from '../pricing/PriceContext'
import { Budget, PriceButton } from '../pricing/Budget'
import { ItemEditor } from '../pricing/ItemEditor'

type Props = {
  data: PlannedWeek
  home: Home
  shopping: Shopping
  saveChecks: (value: Shopping, singleItem: boolean) => void
  heading: string
}
const icons = [Apple, Beef, Milk, Wheat, Amphora]

export function GroceryList({ data, home, shopping, saveChecks, heading }: Props) {
  const [person, setPerson] = useState('')
  const [aisle, setAisle] = useState('')
  const [filter, setFilter] = useState('')
  const [remaining, setRemaining] = useState(false)
  const [error, setError] = useState('')
  const [copy, setCopy] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [open, setOpen] = useState('')
  const [editing, setEditing] = useState('')
  const [missing, setMissing] = useState(false)
  const { pricing, quotes } = usePrices()
  const estimate = basket(data, pricing, quotes)
  const people = { ...home.profiles, ...home.family }
  const checked = checkedFor(data, shopping, pricing)
  const rows = itemRows(data, person, pricing)
  const title = person ? people[person].name + '’s share' : 'Household purchases'
  const priceSummary =
    !person && estimate.known
      ? (estimate.complete ? 'Estimate' : 'Priced subtotal') +
        ' · ' +
        money(estimate.subtotal) +
        ' · ' +
        estimate.known +
        '/' +
        estimate.total +
        ' priced'
      : ''
  const markdown =
    groceryMarkdown(rows, title + ' · ' + heading, checked, !!person) +
    (priceSummary ? '\n\n' + priceSummary : '')
  const count = Object.keys(checked).length
  const total = Object.keys(data.groceries).length
  const visible = rows.filter(
    (r) =>
      (!aisle || r.aisle === aisle) &&
      (!remaining || !checked[r.id]) &&
      (person || !missing || estimate.lines[r.id]?.amount == null) &&
      r.name.toLowerCase().includes(filter.trim().toLowerCase()),
  )
  function save(value: Shopping, singleItem: boolean) {
    try {
      saveChecks(value, singleItem)
      setCopy('')
      setError('')
      setConfirm(false)
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  function resetFilters() {
    setRemaining(false)
    setFilter('')
    setAisle('')
    setMissing(false)
    setOpen('')
  }
  async function copyList() {
    try {
      await navigator.clipboard.writeText(markdown)
      setCopy('copied')
    } catch {
      setCopy('manual')
    }
  }
  return (
    <>
      {!person && (
        <Budget
          data={data}
          estimate={estimate}
          checked={checked}
          missing={missing}
          showMissing={setMissing}
        />
      )}
      {editing && <ItemEditor id={editing} row={data.groceries[editing]} close={() => setEditing('')} />}
      {priceSummary && <p className="kitchen-print">{priceSummary}</p>}
      <div className="grocery-layout">
        <aside className="shopping-tools kitchen-screen">
          <div className="shop-count">
            <Waves />
            <div>
              <div className="kicker">Household basket</div>
              <strong aria-live="polite">
                {count} of {total} <small>checked</small>
              </strong>
            </div>
            <div className="basket-ring">
              <ShoppingBasket size={26} />
            </div>
            <progress aria-label="Items checked" value={count} max={total} />
            <div className="basket-actions">
              <span>{count === total ? 'All done' : total - count + ' left to buy'}</span>
              {!!count && !confirm && <button onClick={() => setConfirm(true)}>Clear checks</button>}
            </div>
            {confirm && (
              <div className="basket-confirm">
                Clear this week's checks?<button onClick={() => setConfirm(false)}>Keep</button>
                <button onClick={() => save({ ...shopping, [data.week.week_start]: {} }, false)}>
                  Clear all
                </button>
              </div>
            )}
          </div>
          <div className="panel aisle-nav" role="group" aria-label="Filter by aisle">
            {['', ...aisles].map((name, i) => {
              const items = rows.filter((r) => !name || r.aisle === name)
              const Icon = i ? icons[i - 1] : ShoppingBasket
              const left = items.filter((r) => !checked[r.id]).length
              return (
                <button
                  key={name}
                  aria-label={name || 'All aisles'}
                  aria-pressed={aisle === name}
                  onClick={() => setAisle(name)}
                >
                  <Icon size={19} />
                  {name || 'All aisles'}
                  <b>{person ? items.length : !left && items.length ? <Check size={15} /> : left}</b>
                </button>
              )
            })}
          </div>
          <div className="kitchen-actions">
            <button className="k-button" onClick={copyList}>
              <ClipboardCopy size={17} />
              Copy Markdown
            </button>
            <Print label="Print list" />
          </div>
          {copy === 'copied' && (
            <p className="muted" role="status">
              Full list copied.
            </p>
          )}
          {copy === 'manual' && (
            <label className="field">
              Copy the full list
              <textarea
                aria-label="Markdown grocery list"
                rows={5}
                onFocus={(e) => e.currentTarget.select()}
                readOnly
                value={markdown}
              />
            </label>
          )}
          <p className="k-note">
            Copy and print include all aisles in this view. Pack sizes are estimates. Check the label for
            cooked or drained weight.
          </p>
        </aside>
        <div className="shopping-items">
          <div className="grocery-filters kitchen-screen">
            <div className="grocery-finder">
              <Search size={18} />
              <input
                type="search"
                aria-label="Search groceries"
                value={filter}
                placeholder="Find an ingredient"
                onChange={(e) => setFilter(e.target.value)}
              />
              {filter && (
                <button aria-label="Clear search" onClick={() => setFilter('')}>
                  <X size={16} />
                </button>
              )}
            </div>
            <select
              aria-label="List for"
              value={person}
              onChange={(e) => {
                setPerson(e.target.value)
                resetFilters()
                setCopy('')
              }}
            >
              <option value="">Household purchases</option>
              {Object.entries(people).map(([id, p]) => (
                <option key={id} value={id}>
                  {p.name}’s share
                </option>
              ))}
            </select>
            {!person && (
              <label>
                <input
                  type="checkbox"
                  checked={remaining}
                  onChange={(e) => setRemaining(e.target.checked)}
                />
                Hide checked
              </label>
            )}
          </div>
          <h2 className="kitchen-print">{title}</h2>
          {person && (
            <p className="personal-note">
              These quantities show {people[person].name}’s share of household requirements, including their
              share of rounded raw bags. Store surplus stays with the household.
            </p>
          )}
          {error && (
            <p className="notice shop-error" role="alert">
              {error}
            </p>
          )}
          {!visible.length && (
            <div className="panel grocery-empty kitchen-screen">
              <ShoppingBasket size={34} />
              <h2>{remaining && count === total ? 'Everything is checked' : 'No items to show'}</h2>
              <button className="k-button" onClick={resetFilters}>
                Show all items
              </button>
            </div>
          )}
          {aisles.map((name, i) => {
            const list = rows.filter((r) => r.aisle === name)
            if (!list.length) return null
            const shown = visible.filter((r) => r.aisle === name)
            const Icon = icons[i]
            return (
              <section
                className={'panel aisle-group' + (!shown.length ? ' filtered-out' : '')}
                aria-label={name}
                key={name}
              >
                <div className="aisle-title">
                  <span>
                    <Icon size={20} />
                  </span>
                  <h2>{name}</h2>
                  <b className="kitchen-screen">
                    {shown.length} {shown.length === 1 ? 'item' : 'items'}
                  </b>
                </div>
                {list.map((r) => {
                  const done = !person && !!checked[r.id]
                  const line = person ? undefined : estimate.lines[r.id]
                  const product = line?.offer.source === 'manual' ? line.offer.label : line?.live?.title
                  return (
                    <div
                      key={r.id}
                      className={
                        'store-item' + (done ? ' picked' : '') + (!shown.includes(r) ? ' filtered-out' : '')
                      }
                    >
                      <div className="purchase-row">
                        <label className={person ? 'share-row' : ''}>
                          {!person && (
                            <input
                              type="checkbox"
                              aria-label={'Check ' + r.name}
                              checked={done}
                              onChange={(e) =>
                                save(toggleItem(shopping, data, r.id, e.target.checked, pricing), true)
                              }
                            />
                          )}
                          <span className="item-name">
                            {r.name}
                            <small>
                              {r.form}
                              {line?.live?.aisle ? ' · Aisle ' + line.live.aisle : ''}
                            </small>
                            {product && <small className="product-name kitchen-screen">{product}</small>}
                          </span>
                          <span className="item-amount">
                            {r.amount}
                            {r.details && <small>{r.details}</small>}
                            {line?.offer.basis === 'bulk' && line.price != null && (
                              <small className="kitchen-screen">
                                {money(line.price)} / {line.offer.size} {line.offer.unit}
                              </small>
                            )}
                          </span>
                        </label>
                        {!person && (
                          <PriceButton
                            name={r.name}
                            line={estimate.lines[r.id]}
                            open={() => setEditing(r.id)}
                          />
                        )}
                        {!person && (
                          <button
                            className="show-shares kitchen-screen"
                            aria-expanded={open === r.id}
                            aria-label={'Portions for ' + r.name}
                            onClick={() => setOpen(open === r.id ? '' : r.id)}
                          >
                            <ChevronDown size={17} />
                          </button>
                        )}
                      </div>
                      {!person && open === r.id && (
                        <div className="share-detail kitchen-screen">
                          <b>Needed · {quantity(r.row.required, food(r.id).unit)}</b>
                          {Object.entries(r.row.shares).map(([id, v]) => (
                            <span key={id}>
                              {people[id].name} · {quantity(v, food(r.id).unit)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </section>
            )
          })}
          <p className="kitchen-print list-note">
            Pack sizes are estimates. Check the product label. Cooked and drained quantities refer to the
            food in that state.
          </p>
        </div>
      </div>
    </>
  )
}
