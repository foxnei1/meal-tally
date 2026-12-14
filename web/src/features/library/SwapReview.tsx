import { useState } from 'react'
import { SwapCost } from '../pricing/Budget'
import { ArrowRight, BookOpen, Check, ShoppingBasket, CookingPot } from 'lucide-react'
import { type PlannedWeek } from '../../app/calendar'
import { food, fmt, labels, mealCalories, portions, recipe, weekdays } from '../../app/sample'
import { checkedFor, quantity } from '../../app/kitchen'
import { namesOf } from '../../app/household'
import {
  diners,
  conflicts,
  menuAt,
  otherChanges,
  portionsFor,
  purchaseChanges,
  type Selection,
} from '../../app/swaps'

import { type LocalPlan, storageMessage } from '../../data/localStorageRepository'
import { reviewMessages } from '../planner/review'
import { Plate } from '../planner/Meals'
import { Purchases } from '../kitchen/Actions'
import { type Bag } from '../../domain/nutrition/types'

type Props = {
  saved: LocalPlan
  before: PlannedWeek
  after: PlannedWeek
  selection: Selection
  show: (key: string) => void
  cancel: () => void
  apply: () => void
}

export function SwapReview({ saved, before, after, selection, show, cancel, apply }: Props) {
  const [error, setError] = useState('')
  const { day, slot } = selection
  const home = saved.settings.home
  const people = { ...home.profiles, ...home.family }
  const ids = diners(before, selection)
  const plates = ids.filter((id) => home.profiles[id])
  const a = menuAt(before.week, selection),
    b = menuAt(after.week, selection)
  const blocked = after.status === 'infeasible' || after.status === 'search_incomplete'
  const current = b === a
  const exclusions = conflicts(home, ids, b, after.week.editions)
  const messages = reviewMessages(after.plans, namesOf(home))
  const changes = blocked ? [] : purchaseChanges(before, after, saved.pricing)
  const checked = checkedFor(before, saved.shopping, saved.pricing)
  const recheck = changes.filter((change) => checked[change.id])
  const more = blocked ? [] : otherChanges(before, after, selection)
  const alteredDays = blocked
    ? []
    : weekdays.flatMap((label, i) => {
        const old = before.prep.filter((bag) => bag.day === i)
        const next = after.prep.filter((bag) => bag.day === i)
        return JSON.stringify(old) === JSON.stringify(next) ? [] : [{ label, old, next }]
      })
  function bags(rows: Bag[]) {
    if (!rows.length) return 'No raw bags'
    return rows
      .map(
        (bag) =>
          recipe(bag.recipe, after.week.editions).name +
          ' · ' +
          quantity(bag.raw, 'oz') +
          ' raw (' +
          Object.keys(bag.portions)
            .map((id) => people[id].name)
            .join(', ') +
          ')',
      )
      .join(' / ')
  }
  function picture(key: string, label: string) {
    return (
      <button
        className="compare-dish"
        onClick={() => show(key)}
        aria-label={'View ' + label.toLowerCase() + ' recipe'}
      >
        <Plate id={key} large />
        <span>
          <small>{label}</small>
          <strong>{recipe(key, after.week.editions).name}</strong>
        </span>
        <BookOpen size={17} />
      </button>
    )
  }
  const needsReview = after.status === 'approximate' || messages.length > 0
  return (
    <div className="review-layout">
      <section className="panel comparison-panel">
        <h2>Meal preview</h2>
        <div className="swap-pictures">
          {picture(a, 'Current')}
          <ArrowRight size={20} />
          {picture(b, 'Proposed')}
        </div>
        {current ? (
          <p className="personal-note">This recipe is already on the menu for this meal.</p>
        ) : blocked ? (
          <div className="swap-problems" role="alert">
            <h3>{exclusions.length ? 'Food exclusion' : 'This swap doesn’t fit'}</h3>
            {exclusions.length > 0 ? (
              <p>{exclusions.join(', ')}. Choose another recipe for these diners.</p>
            ) : (
              messages.map((m) => <p key={m}>{m}</p>)
            )}
            <p>Your plan and shopping list are unchanged.</p>
          </div>
        ) : (
          <>
            <h3>Portions for {labels[slot].toLowerCase()}</h3>
            {!ids.length && (
              <p className="muted">No one is eating this meal. Only the menu selection changes.</p>
            )}
            {ids.map((id) => {
              const left = portionsFor(before, selection, id)
              const right = portionsFor(after, selection, id)
              const old = before.plans[id],
                next = after.plans[id]
              const measured = old && next && old.status !== 'infeasible' && next.status !== 'infeasible'
              const keys = [...new Set([...Object.keys(right.quantities), ...Object.keys(left.quantities)])]
              return (
                <details key={id} className="plate-changes" open={id === ids[0] || undefined}>
                  <summary>
                    {people[id].name}
                    {right.count === 2 ? ' · 2 servings' : ''}
                    <span>
                      {measured
                        ? fmt(mealCalories(old.days[day])[slot]) +
                          ' → ' +
                          fmt(mealCalories(next.days[day])[slot]) +
                          ' kcal'
                        : 'Family estimate'}
                    </span>
                  </summary>
                  <table>
                    <thead>
                      <tr>
                        <th>Ingredient</th>
                        <th>Before</th>
                        <th>After</th>
                      </tr>
                    </thead>
                    <tbody>
                      {keys.map((key) => (
                        <tr key={key}>
                          <th scope="row">
                            {food(key).name}
                            {food(key).state === 'cooked' ? ' (cooked)' : ''}
                          </th>
                          <td>{key in left.quantities ? portions(left.quantities[key], key) : '—'}</td>
                          <td>{key in right.quantities ? portions(right.quantities[key], key) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )
            })}
            {more.length > 0 && (
              <details className="other-plates">
                <summary>Other portions adjusted · {more.length}</summary>
                {more.map((c) => (
                  <div key={c.id + c.day + c.slot}>
                    <b>
                      {people[c.id].name} · {weekdays[c.day]} ·{' '}
                      {recipe(c.meal.recipe, after.week.editions).name}
                    </b>
                    {c.changed.map((k) => (
                      <p key={k}>
                        {food(k).name} · {portions(c.meal.quantities[k], k)} →{' '}
                        {portions(c.next.quantities[k], k)}
                      </p>
                    ))}
                  </div>
                ))}
              </details>
            )}
            <h3>
              <ShoppingBasket size={19} />
              Grocery changes · {changes.length}
            </h3>
            <SwapCost before={before} after={after} />
            {!!recheck.length && (
              <p className="notice">
                Check again after saving · {recheck.map((c) => food(c.id).name).join(', ')}
              </p>
            )}
            {changes.length ? (
              <Purchases changes={changes} />
            ) : (
              <p className="muted">Purchases stay the same.</p>
            )}
            <h3>
              <CookingPot size={19} />
              Prep bags · {before.bags} → {after.bags}
            </h3>
            {alteredDays.length ? (
              alteredDays.map(({ label, old, next }) => (
                <div key={label} className="bag-diff">
                  <b>{label}</b>
                  <p>Before · {bags(old)}</p>
                  <p>After · {bags(next)}</p>
                </div>
              ))
            ) : (
              <p className="muted">Raw bags stay the same.</p>
            )}
          </>
        )}
      </section>
      <aside className="panel swap-check">
        <div className="kicker">Weekly review</div>
        <h2>
          {current
            ? 'Already planned'
            : blocked
              ? 'Choose another meal'
              : needsReview
                ? 'Review differences'
                : 'Fits your plan'}
        </h2>
        {!blocked && !current && (
          <>
            {plates.map((id) => {
              const p = after.plans[id]
              if (p.status === 'infeasible') return null
              return (
                <div className="review-target" key={id}>
                  <b>{people[id].name}</b>
                  <span>
                    Week · {fmt(p.weekly_kcal)} / {fmt(p.energy.budget)} kcal
                  </span>
                  <span>
                    {weekdays[day]} · {fmt(p.days[day].kcal)} kcal ·{' '}
                    {Math.round(p.days[day].protein_mg / 1000)} g protein ·{' '}
                    {Math.round(p.days[day].fiber_mg / 1000)} g fiber
                  </span>
                </div>
              )
            })}
            {messages.map((m, i) => (
              <p key={i} className="notice">
                {m}
              </p>
            ))}
            <p className="muted">
              Only this date changes. The planner recalculates portions across the week. Logged intake stays
              unchanged.
            </p>
            <button
              className="primary"
              onClick={() => {
                try {
                  apply()
                } catch (e) {
                  setError(storageMessage(e))
                }
              }}
            >
              <Check size={18} />
              {after.status === 'approximate'
                ? 'Accept shortfalls and swap'
                : messages.length
                  ? 'Acknowledge warnings and swap'
                  : 'Confirm swap'}
            </button>
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
          </>
        )}
        <button className="swap-back" onClick={cancel}>
          {blocked || current ? 'See other recipes' : 'Cancel preview'}
        </button>
      </aside>
    </div>
  )
}
