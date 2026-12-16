import { localTime, fmt, weekdays } from '../app/sample'
import { clock } from '../domain/nutrition/schedule'
import { catalogFor, latest, numberOf } from '../domain/catalog/library'
import { catalog } from '../domain/catalog/generated'
import { breakfastFor } from '../domain/nutrition/scaler'
import { excludedIngredient } from '../domain/nutrition/family'
import type { Breakfast, Member } from '../domain/nutrition/types'
import { useCookbook } from '../features/library/Ratings'
import { Toggle } from './ScheduleControls'
import './mealSettings.css'

export function RefeedBreakfast({
  value,
  exclude,
  change,
}: {
  value: Pick<Member, 'refeed' | 'daily_18_6' | 'window_start' | 'breakfast'>
  exclude: string[]
  change: (b?: Breakfast) => void
}) {
  const {
    library: { editions },
  } = useCookbook()
  const day = value.refeed
  if (day == null) return null
  const foods = catalogFor(editions)
  const current = value.breakfast
  const start = value.daily_18_6 ? (value.window_start ?? '12:00') : '12:00'
  const times = Array.from({ length: 36 }, (_, i) => clock(i * 30)).filter((t) => t < start)
  const options = [...latest(editions).values(), ...Object.keys(catalog.meals)].filter(
    (id) => foods.meals[id].slot < 2,
  )
  if (current && !foods.meals[current.recipe])
    return (
      <section className="refeed-box">
        <p role="alert">
          The saved breakfast recipe is unavailable. Remove it to choose another breakfast.
        </p>
        <button className="secondary" type="button" onClick={() => change(undefined)}>
          Remove missing breakfast
        </button>
      </section>
    )
  if (current && !options.includes(current.recipe)) options.push(current.recipe)
  const allowed = (id: string) => !excludedIngredient(foods, id, exclude)
  const defaultId = allowed('raspberry') ? 'raspberry' : options.find(allowed)
  const selected = current ? breakfastFor(foods, day, current) : undefined
  return (
    <section className="refeed-box">
      <div className="meal-setting-row">
        <strong>Refeed breakfast</strong>
        {(current || (times.length > 0 && defaultId)) && (
          <Toggle
            label="Refeed breakfast"
            on={!!current}
            toggle={() =>
              change(
                current
                  ? undefined
                  : {
                      recipe: defaultId!,
                      time: times.includes('08:00') ? '08:00' : times.at(-1)!,
                      quarters: 4,
                    },
              )
            }
          />
        )}
      </div>
      <p>
        {!times.length
          ? 'Meal 1 starts at midnight. Choose a later eating window to add breakfast.'
          : !defaultId
            ? 'There are no breakfast recipes that fit these exclusions.'
            : 'Add a fourth meal on ' +
              weekdays[day] +
              '. Meal 1, snack and dinner keep their usual times.'}
      </p>
      {current && selected && (
        <>
          <div className="breakfast-fields">
            <label className="field">
              Breakfast time
              <select value={current.time} onChange={(e) => change({ ...current, time: e.target.value })}>
                {!times.includes(current.time) && (
                  <option value={current.time}>Choose an earlier time</option>
                )}
                {times.map((t) => (
                  <option key={t} value={t}>
                    {localTime(t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Breakfast serving
              <select
                value={current.quarters}
                onChange={(e) => change({ ...current, quarters: Number(e.target.value) })}
              >
                {['¼ serving', '½ serving', '¾ serving', '1 serving'].map((v, i) => (
                  <option key={i} value={i + 1}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Breakfast recipe
              <select
                value={current.recipe}
                onChange={(e) => change({ ...current, recipe: e.target.value })}
              >
                {options.map((id) => (
                  <option key={id} value={id} disabled={!allowed(id)}>
                    {foods.meals[id].name}
                    {editions[id] ? ' · v' + numberOf(id) : ''}
                    {!allowed(id) ? ' · Excluded' : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>
            <strong>
              {localTime(current.time)} · {fmt(Math.round(selected.kcal))} kcal
            </strong>{' '}
            included in the day’s total.{' '}
            {value.daily_18_6 ? 'The eating window starts earlier on this day only.' : ''}
          </p>
          {!allowed(current.recipe) && (
            <p className="notice">Choose another breakfast to avoid an excluded ingredient.</p>
          )}
        </>
      )}
    </section>
  )
}
