import { useEffect, useState } from 'react'
import { ArrowLeft, CalendarCheck, ChevronDown, CircleCheck, History, Moon, WifiOff } from 'lucide-react'
import { dailyName, dateRange, householdToday } from '../../app/calendar'
import { aisles, quantity } from '../../app/kitchen'
import { food, fmt, labels, localTime, portions, recipe, weekdays } from '../../app/sample'
import { shift } from '../../app/progress'
import { addAmounts, exact } from '../../domain/nutrition/exact'
import { date } from '../../domain/nutrition/schedule'
import type { Snapshot } from '../../data/history'
import type { LocalPlan } from '../../data/planRecord'
import type { Cloud } from '../sync/mode'
import { Handling } from '../kitchen/PrepSheet'
import { Plate } from '../planner/Meals'
import { methodFor } from '../../domain/catalog/library'
import './saved.css'

type Link = { day: string; revision?: number }
const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
const range = (start: string) => dateRange([start, shift(start, 6)])
const contains = (w: Snapshot, d: string) => w.start <= d && shift(w.start, 6) >= d

export function PlanHistory({
  saved,
  cloud,
  member,
  link,
  keep,
  back,
}: {
  saved: LocalPlan
  cloud?: Cloud
  member: string
  link: Link
  keep: () => void
  back: () => void
}) {
  const [rows, setRows] = useState<Snapshot[] | undefined>(cloud ? undefined : (saved.history ?? []))
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!cloud) return
    let cancelled = false
    cloud
      .history()
      .then((w) => {
        if (!cancelled) setRows(w)
      })
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [cloud?.plan, retry])
  const linked = link.revision !== undefined
  const missing =
    linked && !rows?.some((w) => w.revision === link.revision && contains(w, link.day) && w.people[member])
  return (
    <div className="saved-view">
      <div className="page-title">
        <div>
          <div className="kicker">Household · Read only</div>
          <h1>Plan history</h1>
        </div>
        <button className="secondary" onClick={back}>
          <ArrowLeft size={17} /> Back
        </button>
      </div>
      {error ? (
        <section className="panel">
          <p role="alert">{error}</p>
          <button
            className="secondary"
            onClick={() => {
              setError('')
              setRetry(retry + 1)
            }}
          >
            Try again
          </button>
        </section>
      ) : !rows ? (
        <p role="status">Opening saved weeks…</p>
      ) : missing ? (
        <section className="panel">
          <h2>Original portions unavailable</h2>
          <p>
            Version {link.revision} from {dailyName(link.day)} has no saved meal details. The calories in
            your check-in are still on record.
          </p>
        </section>
      ) : !rows.length ? (
        <section className="panel">
          <History />
          <h2>No saved weeks yet</h2>
          <p className="muted">
            Keep the current three weeks, including individual portions, grocery checks and prep bags.
            Future meal changes and “As planned” check-ins save versions automatically.
          </p>
          <button className="primary" onClick={keep}>
            Save current plan to history
          </button>
        </section>
      ) : (
        <SavedWeeks rows={rows} member={member} link={link} />
      )}
    </div>
  )
}

export function OfflineView({
  rows,
  member,
  savedAt,
  retry,
  remove,
}: {
  rows: Snapshot[]
  member: string
  savedAt: string
  retry: () => void
  remove?: () => void
}) {
  return (
    <main className="wrap saved-view offline-view">
      <div className="offline-head">
        <strong>
          <WifiOff size={20} /> Offline · Read only
        </strong>
        <button className="secondary" onClick={retry}>
          Reconnect
        </button>
      </div>
      <div className="page-title">
        <div>
          <div className="kicker">Meal Tally · {rows[0].name}</div>
          <h1>Saved meal plan</h1>
          <p className="muted">Last saved {time(savedAt)}</p>
        </div>
      </div>
      <SavedWeeks rows={rows} member={member} link={{ day: householdToday(rows[0].zone) }} offline />
      {remove && (
        <button className="cancel" onClick={remove}>
          Remove offline copy from this device
        </button>
      )}
    </main>
  )
}
function SavedWeeks({
  rows,
  member,
  link,
  offline = false,
}: {
  rows: Snapshot[]
  member: string
  link: Link
  offline?: boolean
}) {
  const starts = [...new Set(rows.map((row) => row.start))].sort().reverse()
  const initial = rows.find((r) => contains(r, link.day))?.start ?? starts[0]
  const [start, setStart] = useState(initial)
  const versions = rows.filter((r) => r.start === start).sort((a, b) => b.revision - a.revision)
  const [version, setVersion] = useState(link.revision)
  const w = versions.find((r) => r.revision === version) ?? versions[0]
  const [who, setWho] = useState(member)
  const id = w.people[who] ? who : Object.keys(w.people)[0]
  const p = w.people[id]
  const [day, setDay] = useState(contains(w, link.day) ? date(link.day).dayOfWeek % 7 : 0)
  const [tab, setTab] = useState('Meals')
  const d = p.days[day]
  const stamp = shift(w.start, day)
  const tabs = ['Meals', 'Groceries', 'Prep']
  return (
    <>
      <div className="saved-controls">
        <label>
          Week
          <select
            value={start}
            onChange={(e) => {
              setStart(e.target.value)
              setVersion(undefined)
            }}
          >
            {starts.map((s) => (
              <option value={s} key={s}>
                {range(s)}
              </option>
            ))}
          </select>
        </label>
        {!offline && (
          <label>
            Saved version
            <select value={w.revision} onChange={(e) => setVersion(Number(e.target.value))}>
              {versions.map((r) => (
                <option key={r.revision} value={r.revision}>
                  #{r.revision} · {time(r.at)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="segmented" role="group" aria-label="Saved plan sections">
          {tabs.map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
      </div>
      {offline && !rows.some((r) => contains(r, link.day)) && (
        <p className="notice">Today is outside the saved dates. Reconnect for newer weeks.</p>
      )}
      {tab === 'Meals' ? (
        <div className="saved-columns">
          <section className="panel saved-people">
            <label>
              Portions for
              <select value={id} onChange={(e) => setWho(e.target.value)}>
                {Object.entries(w.people).map(([k, person]) => (
                  <option key={k} value={k}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="saved-days">
              {p.days.map((row, i) => (
                <button
                  key={i}
                  aria-pressed={i === day}
                  aria-label={dailyName(shift(start, i))}
                  onClick={() => setDay(i)}
                >
                  <span>{weekdays[i].slice(0, 3)}</span>
                  <b>{date(start).add({ days: i }).day}</b>
                  <small>
                    {row.kcal === null ? (
                      row.meals.length + ' meals'
                    ) : row.kcal ? (
                      fmt(row.kcal)
                    ) : (
                      <Moon size={14} />
                    )}
                  </small>
                </button>
              ))}
            </div>
            {p.budget !== null ? (
              <p className="muted">
                Weekly target {fmt(p.budget)} kcal ·{' '}
                {fmt(p.days.reduce((sum, r) => sum + (r.kcal ?? 0), 0))} kcal planned
              </p>
            ) : (
              <p className="muted">Family cooking quantities</p>
            )}
          </section>
          <section className="panel saved-meals" key={w.start + w.revision + id + day}>
            <div className="kicker">
              {p.name} · {w.status === 'approximate' ? 'Saved with shortfalls' : 'Saved portions'}
            </div>
            <h2>{dailyName(stamp)}</h2>
            {d.kcal !== null && d.kcal > 0 && (
              <p className="muted">
                {fmt(d.kcal)} / {fmt(d.target!)} kcal · {fmt(Math.round(d.protein! / 1000))} g protein ·{' '}
                {fmt(Math.round(d.fiber! / 1000))} g fiber
              </p>
            )}
            {!d.meals.length && (
              <p className="saved-line">
                <Moon size={18} />
                {d.kcal === 0 ? 'Full fast · 0 kcal' : 'No shared meals'}
              </p>
            )}
            {[...d.meals]
              .sort((a, b) => Number(!!b.breakfast) - Number(!!a.breakfast))
              .map((m) => {
                const dish = recipe(m.recipe, w.editions)
                const method = methodFor(m.recipe, w.editions)
                const batch = Object.values(w.people).flatMap((person) =>
                  person.days[day].meals.filter(
                    (x) => x.recipe === m.recipe && x.breakfast === m.breakfast,
                  ),
                )
                return (
                  <details key={m.recipe + (m.breakfast ? '_breakfast' : '')}>
                    <summary>
                      <Plate id={m.recipe} />
                      <span>
                        <small>
                          {m.breakfast ? 'Breakfast' : labels[dish.slot]}
                          {m.time ? ' · ' + localTime(m.time) : ''}
                          {m.count ? ' · 2 servings' : ''}
                        </small>
                        <b>{dish.name}</b>
                      </span>
                      <ChevronDown size={18} />
                    </summary>
                    <div className="saved-items">
                      <div>
                        <b>Ingredient</b>
                        <b>{p.name}</b>
                        <b>Batch</b>
                      </div>
                      {Object.entries(m.quantities).map(([k, q]) => (
                        <div key={k}>
                          <span>{food(k).name}</span>
                          <span>{portions(q, k)}</span>
                          <span>{portions(exact(addAmounts(batch.map((x) => x.quantities[k]))), k)}</span>
                        </div>
                      ))}
                    </div>
                    <p className="muted">
                      Meat and seafood amounts are cooked. {m.count ? 'Both servings are included. ' : ''}
                      {method.tools}
                    </p>
                    <h3>How to make it</h3>
                    <ol>
                      {method.steps.map((step, index) => (
                        <li key={index}>{step.text}</li>
                      ))}
                    </ol>
                  </details>
                )
              })}
          </section>
        </div>
      ) : tab === 'Groceries' ? (
        <section className="panel saved-list">
          <h2>Household groceries</h2>
          <p className="muted">
            {Object.values(w.list).filter((item) => item.checked).length} of {Object.keys(w.list).length}{' '}
            checked when saved
          </p>
          {aisles.map((aisle) => {
            const items = Object.entries(w.list)
              .filter(([k]) => food(k).aisle === aisle)
              .sort(([a], [b]) => food(a).name.localeCompare(food(b).name))
            return items.length ? (
              <section key={aisle}>
                <h3>{aisle}</h3>
                {items.map(([k, r]) => (
                  <div key={k} className="saved-line">
                    {r.checked ? (
                      <CircleCheck aria-label="Checked" size={18} />
                    ) : (
                      <span className="empty-check" />
                    )}
                    <span>
                      {food(k).name}
                      <small>
                        {r.form} · Need {quantity(r.required, r.unit)}
                      </small>
                    </span>
                    <b>{quantity(r.buy, r.unit)}</b>
                  </div>
                ))}
              </section>
            ) : null
          })}
        </section>
      ) : (
        <section className="panel saved-list">
          <h2>
            <CalendarCheck size={19} /> {w.bags.length} prep bags
          </h2>
          {w.bags.map((bag, i) => (
            <details key={i}>
              <summary>
                <Plate id={bag.recipe} />
                <span>
                  <small>
                    {weekdays[bag.day]} · {food(bag.ingredient).name} · {portions(bag.raw, bag.ingredient)}{' '}
                    raw
                  </small>
                  <b>{recipe(bag.recipe, w.editions).name}</b>
                </span>
                <ChevronDown size={18} />
              </summary>
              {Object.entries(bag.portions).map(([k, q]) => (
                <p className="saved-line" key={k}>
                  {w.people[k].name}
                  <b>{portions(q, bag.ingredient)} cooked</b>
                </p>
              ))}
              <Handling bag={{ fish_warning: bag.fish, ingredient: bag.ingredient }} />
            </details>
          ))}
        </section>
      )}
    </>
  )
}
