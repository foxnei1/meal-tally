import { useMemo, useState } from 'react'
import { Beef, BookOpen, Check, CookingPot, ShieldAlert, Wheat } from 'lucide-react'
import type { PlannedWeek } from '../../app/calendar'
import type { Home } from '../../app/household'
import {
  bagModes,
  bagPreview,
  purchase,
  bagTime,
  quantity,
  ratio,
  staples,
  checkedFor,
  type Bagging,
  type Shopping,
} from '../../app/kitchen'
import { food, recipe, weekdays } from '../../app/sample'
import { storageMessage } from '../../data/localStorageRepository'
import { addAmounts, exact } from '../../domain/nutrition/exact'
import { date } from '../../domain/nutrition/schedule'
import type { Bag } from '../../domain/nutrition/types'
import { Modal } from '../../components/Modal'
import { Detail, Plate } from '../planner/Meals'
import { Print, Purchases } from './Actions'

import type { Pricing } from '../../app/pricing'
type Props = {
  data: PlannedWeek
  home: Home
  applyBags: (data: PlannedWeek) => void
  shopping: Shopping
  pricing?: Pricing
}
const fishCode = 'https://www.fda.gov/media/194741/download?attachment=#page=98'
const guide = 'https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling'
export function Handling({ bag }: { bag: Pick<Bag, 'ingredient' | 'fish_warning'> }) {
  const sea = bag.fish_warning || food(bag.ingredient).tags.some((t) => t === 'shellfish')
  return (
    <div className={'handling' + (sea ? ' seafood' : '')}>
      {sea ? (
        <>
          <b>Vacuum-packed seafood</b> · If labeled to stay frozen until use, remove from the package before
          thawing in the refrigerator.{' '}
          <a href={fishCode} target="_blank" rel="noreferrer">
            FDA Food Code 3-501.13(E)
          </a>
        </>
      ) : (
        <>
          Keep raw {bag.ingredient === 'chicken' ? 'chicken' : 'beef'} separate from ready-to-eat foods.{' '}
          <a href={guide} target="_blank" rel="noreferrer">
            FDA handling
          </a>
        </>
      )}
    </div>
  )
}

type Dish = { breakfast?: boolean; day: number; key: string; member: string }
function dinnerExtras(data: PlannedWeek) {
  const extras: Dish[] = []
  data.week.menu.forEach((menu, day) => {
    const recipes = new Map<string, string>()
    for (const [id, plan] of Object.entries(data.plans)) {
      if (plan.status === 'infeasible') continue
      const d = plan.days[day].meals[2]
      if (d) recipes.set(d.recipe, id)
    }
    for (const [id, diner] of Object.entries(data.week.family ?? {}))
      if (diner.slots.includes(2)) recipes.set(menu[2], id)
    for (const [key, member] of recipes)
      if (!data.prep.some((b) => b.day === day && b.recipe === key)) extras.push({ day, key, member })
  })
  return extras
}
function dayLabel(data: PlannedWeek, day: number) {
  return date(data.plans[data.week.lead].dates[day]).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

function BagLabel({
  data,
  bag,
  n,
  home,
  open,
}: {
  data: PlannedWeek
  bag: Bag
  n: number
  home: Home
  open: (d: Dish) => void
}) {
  const split = Object.entries(bag.portions)
  const family = home.family
  const cooked = exact(addAmounts(Object.values(bag.portions)))
  const openRecipe = () =>
    open({ breakfast: bag.breakfast, day: bag.day, key: bag.recipe, member: split[0][0] })
  return (
    <article
      className="panel bag-card"
      aria-label={'Bag ' + n + ' · ' + recipe(bag.recipe, data.week.editions).name}
    >
      <div className="bag-title">
        <Plate id={bag.recipe} />
        <div>
          <div className="kicker">
            {dayLabel(data, bag.day)} · {bag.breakfast ? 'Breakfast · ' : ''}
            {bagTime(data, bag)}
          </div>
          <h3>{recipe(bag.recipe, data.week.editions).name}</h3>
        </div>
        <b className="bag-no">#{n}</b>
      </div>
      <div className="bag-weights">
        <div>
          <span>Raw · {food(bag.ingredient).name}</span>
          <strong>{quantity(bag.raw, 'oz')}</strong>
        </div>
        <div>
          <span>Cooked target</span>
          <strong>{quantity(cooked, 'oz')}</strong>
        </div>
      </div>
      <div className="portions-split">
        {split.map(([id, value]) => (
          <div key={id}>
            <span>
              {(home.profiles[id] ?? family[id]).name}
              {family[id] && <small> · Family estimate</small>}
            </span>
            <b>{quantity(value, 'oz')}</b>
          </div>
        ))}
      </div>
      {split.length > 1 && (
        <p className="split-ratio">
          If yield varies, divide in order · <b>{ratio(bag)}</b>
        </p>
      )}
      <Handling bag={bag} />
      <button className="bag-recipe kitchen-screen" onClick={openRecipe}>
        <BookOpen size={16} />
        Portions and recipe
      </button>
    </article>
  )
}

export function PrepSheet({ data: base, home, applyBags, shopping, pricing }: Props) {
  const [mode, setMode] = useState(base.week.bagging)
  const [selected, setSelected] = useState<Dish>()
  const [error, setError] = useState('')
  const { data, changes } = useMemo(() => bagPreview(base, mode, pricing), [base, mode, pricing])
  const checked = checkedFor(base, shopping, pricing)
  const preview = base.week.bagging !== mode
  const extras = dinnerExtras(data)
  const grains = useMemo(() => staples(data), [data])
  const proteins = Array.from(new Set(data.prep.map((b) => b.ingredient)))
  const count = changes.filter((c) => checked[c.id]).length
  function choose(m: Bagging) {
    setMode(m)
    setError('')
  }
  return (
    <>
      <div className="prep-toolbar kitchen-screen">
        <div className="bag-mode" role="group" aria-label="Bagging mode">
          {(Object.keys(bagModes) as Bagging[]).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => choose(m)}>
              {mode === m && <Check size={17} />}
              {bagModes[m]}
            </button>
          ))}
        </div>
        <span>
          {preview ? 'Preview only' : mode === home.bagging ? 'Household default' : 'This week only'}
        </span>
        <a className="jump-labels" href="#dinner-labels">
          See labels
        </a>
        <Print label={preview ? 'Print preview' : 'Print prep sheet'} />
      </div>
      <h2 className="kitchen-print">
        {bagModes[mode]}
        {preview ? ' · Unsaved preview' : ''}
      </h2>
      {preview && (
        <section className="panel bag-preview">
          <h2>
            {base.bags} → {data.bags} prep bags
          </h2>
          <p className="muted">
            This change applies to the selected week. Cooked portions stay the same.
            {!changes.length ? ' No purchase quantities change.' : ''}
            {count
              ? ' Review ' + count + ' checked ' + (count === 1 ? 'item' : 'items') + ' before saving.'
              : ''}
          </p>
          {changes.length > 0 && <Purchases changes={changes} />}
          <div className="recheck-actions kitchen-screen">
            <button className="k-button" onClick={() => choose(base.week.bagging)}>
              Cancel preview
            </button>
            <button
              className="k-button solid"
              onClick={() => {
                try {
                  applyBags(data)
                } catch (e) {
                  setError(storageMessage(e))
                }
              }}
            >
              Use for this week
            </button>
          </div>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
      <div className="prep-layout">
        <aside className="prep-summary">
          {!!proteins.length && (
            <section className="panel prep-raw">
              <h2>
                <Beef size={21} />
                Raw protein
              </h2>
              <div className="prep-sum">
                <b>Ingredient</b>
                <b>Bag</b>
                <b>Buy</b>
              </div>
              {proteins.map((id) => {
                const row = data.groceries[id]
                return (
                  <div key={id} className="prep-sum">
                    <span>{food(id).name}</span>
                    <b>{quantity(row.required, 'oz')}</b>
                    <b>{quantity(purchase(id, row, pricing).buy, 'oz')}</b>
                  </div>
                )
              })}
              <p className="k-note">
                Bag the raw amount. The grocery list rounds up to the next purchase increment.
              </p>
            </section>
          )}
          {!!grains.length && (
            <section className="panel prep-staples">
              <h2>
                <Wheat size={20} />
                Grains and pulses
              </h2>
              <p className="k-note">Cooked totals for all meals. Weigh after cooking.</p>
              {grains.map(({ id, days, total }) => (
                <details key={id}>
                  <summary>
                    <span>{food(id).name}</span>
                    <b>{quantity(total, 'g')}</b>
                  </summary>
                  <div className="grain-days">
                    {days.map((value, i) =>
                      value ? (
                        <div key={i}>
                          <span>{weekdays[i]}</span>
                          <b>{quantity(value, 'g')}</b>
                        </div>
                      ) : null,
                    )}
                  </div>
                </details>
              ))}
            </section>
          )}
          <div className="handling-note">
            <h3>
              <ShieldAlert size={18} />
              Food handling
            </h3>
            Keep raw proteins away from other foods. Follow{' '}
            <a
              href="https://www.foodsafety.gov/food-safety-charts/cold-food-storage-charts"
              target="_blank"
              rel="noreferrer"
            >
              storage limits
            </a>{' '}
            and freeze portions you won’t use in time.
            <p>
              Labels show serving times. No verified cooking schedule is available.{' '}
              <a href={guide} target="_blank" rel="noreferrer">
                FDA guidance
              </a>
            </p>
            <small>NO_VERIFIED_SCHEDULE</small>
          </div>
          {grains.length > 0 && (
            <section className="kitchen-print print-grain-plan">
              <h2>Cooked quantities by day</h2>
              <table>
                <thead>
                  <tr>
                    <th>Grams</th>
                    {weekdays.map((d) => (
                      <th key={d}>{d.slice(0, 3)}</th>
                    ))}
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {grains.map((g) => (
                    <tr key={g.id}>
                      <th>{food(g.id).name}</th>
                      {g.days.map((v, i) => (
                        <td key={i}>{v ? quantity(v, 'g').slice(0, -2) : '—'}</td>
                      ))}
                      <td>
                        <b>{quantity(g.total, 'g').slice(0, -2)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </aside>
        <div className="prep-labels" id="dinner-labels">
          <h2>
            <CookingPot size={23} />
            {data.prep.some((b) => b.breakfast) ? 'Prep labels' : 'Dinner labels'}{' '}
            <span>
              {data.bags} {data.bags === 1 ? 'bag' : 'bags'}
            </span>
          </h2>
          <div className="label-grid">
            {data.prep.map((bag, i) => (
              <BagLabel key={i} bag={bag} data={data} home={home} n={i + 1} open={setSelected} />
            ))}
          </div>
          {!!extras.length && (
            <section className="panel other-dinners">
              <h2>Dinners without raw bags</h2>
              {extras.map((d) => (
                <button key={d.day + d.key} onClick={() => setSelected(d)}>
                  <Plate id={d.key} />
                  <span>
                    {dayLabel(data, d.day)}
                    <b>{recipe(d.key, data.week.editions).name}</b>
                  </span>
                  <BookOpen size={17} />
                </button>
              ))}
            </section>
          )}
        </div>
      </div>
      {selected && (
        <Modal label={recipe(selected.key, data.week.editions).name} close={() => setSelected(undefined)}>
          <Detail
            data={data}
            member={selected.member}
            slot={selected.breakfast ? 3 : recipe(selected.key, data.week.editions).slot}
            serving={{ recipe: selected.key }}
            day={selected.day}
            directions
          />
        </Modal>
      )}
    </>
  )
}
