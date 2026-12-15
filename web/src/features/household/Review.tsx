import { useCloudMode } from '../sync/mode'
import { ArrowRight, CheckCircle2, CircleAlert } from 'lucide-react'
import { dateRange, plannedGap, type Calendar, type Settings } from '../../app/calendar'
import {
  food,
  labels,
  fmt,
  hours,
  limitSummary,
  mealOrder,
  mealCalories,
  localTime,
  recipe,
  weekdays,
} from '../../app/sample'
import { MenuReasons, type SuggestionOptions } from './MenuReasons'
import { sourceFor } from '../../app/swaps'
import { namesOf } from '../../app/household'
import { reviewMessages } from '../planner/review'
import { TargetsChart } from '../planner/WeekView'

export function Review({
  settings,
  dates,
  previous,
  focusWeek,
  standalone,
  suggestions,
  changed: changedDates,
  save,
  saveDraft,
}: {
  saveDraft?: () => void
  settings: Settings
  dates: Calendar
  previous?: Calendar
  focusWeek?: number
  standalone: boolean
  suggestions?: SuggestionOptions
  changed: string[]
  save: () => void
}) {
  const cloud = useCloudMode()
  const names = namesOf(settings.home)
  const adults = Object.keys(names)
  const family = Object.values(settings.home.family)
  const blocked = dates.weeks.some((w) => w.status === 'infeasible' || w.status === 'search_incomplete')
  const short = dates.weeks.some((w) => w.status === 'approximate')
  const warnings = dates.weeks.some((w) => adults.some((id) => w.plans[id].warnings.length))
  return (
    <>
      <p className="muted">
        {focusWeek !== undefined
          ? 'Review the selected week. Your other weeks stay the same.'
          : 'Review the next three calendar weeks. The rotation repeats every three weeks.'}{' '}
        Expand Daily meals for individual dishes and calories.
      </p>
      {family.length > 0 && (
        <section className="local-note family-review">
          <div>
            <strong>Family servings</strong>
            {family.map((d) => (
              <p key={d.name}>
                {d.name} · {d.kind === 'child' ? 'Ages ' + d.ageBand : 'Adult'} · {d.quarters / 4} × recipe
                serving · {d.slots.map((slot) => labels[slot]).join(', ')}
              </p>
            ))}
            <p>These amounts are for cooking. Serve family members according to appetite.</p>
          </div>
        </section>
      )}
      {dates.weeks.map(({ week, first, plans, bags, status, conflicts }, i) => {
        if (
          focusWeek !== undefined &&
          focusWeek !== i &&
          status === 'optimal' &&
          !adults.some((id) => plans[id].warnings.length)
        )
          return null
        const old = previous?.weeks[i].week
        const limitAlert = Object.values(plans).some((p) =>
          p.warnings.some((w) => w.code === 'LIMIT_SHORTFALL'),
        )
        const ready = status === 'optimal' && !limitAlert
        const messages = [
          ...reviewMessages(plans, names),
          ...conflicts.map(
            (c) =>
              `${settings.home.family[c.id].name} · ${plans[week.lead].dates[c.day]} · ${labels[c.slot]} contains ${food(c.ingredient).name}, which conflicts with a food exclusion.`,
          ),
        ]
        const swapDates = new Set(
          settings.swaps?.filter((s) => sourceFor(week, s.slot, s.source) === s.source).map((s) => s.day),
        )
        const doubles = adults.flatMap((id) => {
          const p = plans[id]
          if (p.status === 'infeasible') return []
          return p.days.flatMap((d, i) =>
            d.meals.flatMap((m, slot) =>
              m.count === 2
                ? [
                    names[id] +
                      ' · ' +
                      weekdays[i] +
                      ' (' +
                      p.dates[i] +
                      ') · ' +
                      labels[slot] +
                      ' · ' +
                      recipe(m.recipe, week.editions).name +
                      ' × 2',
                  ]
                : [],
            ),
          )
        })
        const changed = plans[week.lead].dates.filter(
          (iso, day) =>
            changedDates.includes(iso) || settings.menu[first + day] !== first + day || swapDates.has(iso),
        ).length
        return (
          <section className="review-week" key={week.week_start}>
            <div className="review-title">
              <h3>{dateRange(plans[week.lead].dates)}</h3>
              {ready ? (
                <span>
                  <CheckCircle2 size={16} />
                  {Object.values(plans).some(
                    (p) => p.limits && p.status !== 'infeasible' && p.delta_kcal < 0,
                  )
                    ? 'Within meal limits'
                    : 'Fits targets'}
                </span>
              ) : (
                <span className="attention">
                  <CircleAlert size={16} />
                  {status === 'approximate'
                    ? 'Shortfalls'
                    : limitAlert && status === 'optimal'
                      ? 'Below goal'
                      : 'Blocked'}
                </span>
              )}
            </div>
            {suggestions &&
              (suggestions.week === undefined || suggestions.week === i) &&
              status !== 'infeasible' &&
              status !== 'search_incomplete' && (
                <MenuReasons
                  settings={settings}
                  data={dates.weeks[i]}
                  index={i}
                  options={suggestions}
                  expanded={focusWeek === i}
                />
              )}
            <div className="review-people">
              {adults.map((id) => {
                const p = plans[id]
                const gap = plannedGap(dates.weeks, i, id, p)
                return (
                  <div key={id}>
                    <strong>{names[id]}</strong>
                    {week.members[id].refeed !== settings.home.profiles[id].routine.refeed && (
                      <p className="notice">
                        Weekly override ·{' '}
                        {week.members[id].refeed == null
                          ? 'Refeed off'
                          : 'Refeed on ' + weekdays[week.members[id].refeed!]}
                        . Review this week in Schedule.
                      </p>
                    )}
                    {week.members[id].fast !== settings.home.profiles[id].routine.fast && (
                      <p className="notice">
                        Weekly override ·{' '}
                        {week.members[id].fast == null
                          ? 'No fast day'
                          : 'Fast on ' + weekdays[week.members[id].fast!]}
                        . Use Schedule to change this week or reset weekly exceptions in Household.
                      </p>
                    )}
                    <p>
                      {fmt(p.energy.budget)} kcal target · {hours(p)}
                    </p>
                    <p>
                      {fmt(p.protein_floor_mg / 1000)} g protein · {fmt(p.fiber_floor_mg / 1000)} g fiber
                    </p>
                    {p.status !== 'infeasible' && <p>{fmt(p.weekly_kcal)} kcal planned</p>}
                    {p.limits && <p className="limit-note">{limitSummary(p)}</p>}
                    {p.breakfast && (
                      <p>
                        Breakfast · {recipe(p.breakfast.meal.recipe, week.editions).name} ·{' '}
                        {fmt(Math.round(p.breakfast.kcal))} kcal
                      </p>
                    )}
                    {gap && (
                      <p>
                        {gap.hours}h from {gap.from} to {gap.to}
                      </p>
                    )}
                    <TargetsChart plan={p} person={week.members[id]} />
                  </div>
                )
              })}
            </div>
            {!!doubles.length && (
              <div className="extra-portions">
                <strong>Two servings at the same meal</strong>
                {doubles.map((text) => (
                  <p key={text}>{text}</p>
                ))}
                <p>Plate amounts and groceries already include both servings.</p>
              </div>
            )}
            {messages.map((t) => (
              <p className="notice" key={t}>
                {t}
              </p>
            ))}
            {status !== 'infeasible' && (
              <details open={focusWeek === i || undefined}>
                <summary>
                  Daily meals · {bags} prep bags
                  {changed ? ' · ' + changed + (changed === 1 ? ' edited day' : ' edited days') : ''}
                </summary>
                {plans[week.lead].dates.map((iso, day) => (
                  <div className="review-day" key={day}>
                    <b>
                      {weekdays[day]} · {iso}
                      {changedDates.includes(iso)
                        ? ' · New menu'
                        : settings.menu[first + day] !== first + day
                          ? ' · Alternate menu'
                          : ''}
                      {swapDates.has(plans[week.lead].dates[day]) ? ' · Meal swap' : ''}
                    </b>
                    {old &&
                      changedDates.includes(iso) &&
                      ['household', ...adults].map((source) => {
                        const changes = labels.flatMap((label, slot) => {
                          if (sourceFor(week, slot, source) !== source) return []
                          const before = (source === 'household' ? old : old.members[source]).menu![day][
                            slot
                          ]
                          const after = (source === 'household' ? week : week.members[source]).menu![day][
                            slot
                          ]
                          return before === after
                            ? []
                            : [label + ' was ' + recipe(before, week.editions).name]
                        })
                        return changes.length ? (
                          <p key={source}>
                            {source === 'household' ? 'Household' : names[source]} · {changes.join(' · ')}
                          </p>
                        ) : null
                      })}
                    {week.menu[day].map((key, slot) => {
                      const diners = family.filter((d) => d.slots.includes(slot))
                      return diners.length ? (
                        <p key={slot}>
                          {recipe(key, week.editions).name} · {diners.map((d) => d.name).join(', ')}
                        </p>
                      ) : null
                    })}
                    {adults.map((id) => {
                      const p = plans[id]
                      if (p.status === 'infeasible') return null
                      const d = p.days[day]
                      const calories = mealCalories(d)
                      return (
                        <p key={id}>
                          {names[id]} ·{' '}
                          {d.kcal
                            ? mealOrder(d.meals)
                                .map(
                                  ({ meal: m, slot }) =>
                                    (slot === 3
                                      ? 'Breakfast ' + localTime(p.schedule.meal_times[day][slot]) + ' · '
                                      : '') +
                                    recipe(m.recipe, week.editions).name +
                                    (m.count === 2 ? ' × 2' : '') +
                                    (p.limits ? ' (' + fmt(calories[slot]) + ' kcal)' : ''),
                                )
                                .join(' / ') +
                              ' · ' +
                              fmt(d.kcal) +
                              ' kcal'
                            : 'Full fast'}
                        </p>
                      )
                    })}
                  </div>
                ))}
              </details>
            )}
          </section>
        )
      })}
      {blocked && saveDraft ? (
        <>
          <p className="muted">
            Keep these profiles and menu choices {cloud ? 'in your cloud plan' : 'in this browser'}. Your
            current plan and weekly exceptions stay unchanged.
          </p>
          <button type="button" className="primary" onClick={saveDraft}>
            Save draft <ArrowRight size={18} />
          </button>
        </>
      ) : (
        <>
          <p className="muted">
            {cloud
              ? 'Saving updates your household across connected devices.'
              : 'Saving updates these weeks and your defaults on this browser. Anyone with this browser profile can see all household and meal details here.'}
          </p>
          <button type="button" className="primary" disabled={blocked} onClick={save}>
            {short
              ? 'Accept shortfalls and save'
              : warnings
                ? 'Acknowledge warnings and save'
                : standalone
                  ? 'Save meal plan'
                  : 'Save household'}
            <ArrowRight size={18} />
          </button>
        </>
      )}
    </>
  )
}
