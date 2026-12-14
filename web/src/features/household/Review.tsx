import { useCloudMode } from '../sync/mode'
import { ArrowRight, CheckCircle2, CircleAlert } from 'lucide-react'
import { dateRange, plannedGap, type Calendar, type Settings } from '../../app/calendar'
import { food, labels, fmt, hours, recipe } from '../../app/sample'
import { sourceFor } from '../../app/swaps'
import { namesOf } from '../../app/household'
import { reviewMessages } from '../planner/review'
import { TargetsChart } from '../planner/WeekView'

export function Review({
  settings,
  dates,
  find,
  attempted,
  save,
  saveDraft,
}: {
  saveDraft?: () => void
  settings: Settings
  dates: Calendar
  find: () => void
  attempted: boolean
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
        Review the household’s meals and targets for the next three calendar weeks. The rotation repeats
        every three weeks. Meal swaps apply only to the selected date.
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
      {blocked && (
        <div className="notice" role="alert">
          <strong>Some meals don’t fit this household.</strong>
          <p>
            {attempted
              ? 'The remaining conflicts need a different menu or profile. Your saved plan is unchanged.'
              : 'Check the 21 preset daily menus for alternatives. Everyone’s exclusions and goals stay in place.'}
          </p>
          {!attempted && (
            <button type="button" className="secondary" onClick={find}>
              Find matching menus <ArrowRight size={16} />
            </button>
          )}
        </div>
      )}
      {attempted && !blocked && (
        <p className="review-good">Review the proposed menus below. Nothing changes until you save.</p>
      )}
      {dates.weeks.map(({ week, first, plans, bags, status, conflicts }, i) => {
        const ready = status === 'optimal'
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
        const changed = plans[week.lead].dates.filter(
          (iso, day) => settings.menu[first + day] !== first + day || swapDates.has(iso),
        ).length
        return (
          <section className="review-week" key={week.week_start}>
            <div className="review-title">
              <h3>{dateRange(plans[week.lead].dates)}</h3>
              {ready ? (
                <span>
                  <CheckCircle2 size={16} />
                  Fits targets
                </span>
              ) : (
                <span className="attention">
                  <CircleAlert size={16} />
                  {status === 'approximate' ? 'Shortfalls' : 'Blocked'}
                </span>
              )}
            </div>
            <div className="review-people">
              {adults.map((id) => {
                const p = plans[id]
                const gap = plannedGap(dates.weeks, i, id, p)
                return (
                  <div key={id}>
                    <strong>{names[id]}</strong>
                    <p>
                      {fmt(p.energy.budget)} kcal target · {hours(p)}
                    </p>
                    <p>
                      {fmt(p.protein_floor_mg / 1000)} g protein · {fmt(p.fiber_floor_mg / 1000)} g fiber
                    </p>
                    {p.status !== 'infeasible' && <p>{fmt(p.weekly_kcal)} kcal planned</p>}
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
            {messages.map((t) => (
              <p className="notice" key={t}>
                {t}
              </p>
            ))}
            {status !== 'infeasible' && (
              <details open={changed > 0 || undefined}>
                <summary>
                  Daily meals · {bags} prep bags
                  {changed ? ' · ' + changed + (changed === 1 ? ' edited day' : ' edited days') : ''}
                </summary>
                {week.menu.map((_, day) => (
                  <div className="review-day" key={day}>
                    <b>
                      {plans[week.lead].dates[day]}
                      {settings.menu[first + day] !== first + day ? ' · Alternate menu' : ''}
                      {swapDates.has(plans[week.lead].dates[day]) ? ' · Meal swap' : ''}
                    </b>
                    {week.menu[day].map((key, slot) => {
                      const diners = family.filter((d) => d.slots.includes(slot))
                      return diners.length ? (
                        <p key={slot}>
                          {recipe(key).name} · {diners.map((d) => d.name).join(', ')}
                        </p>
                      ) : null
                    })}
                    {adults.map((id) => {
                      const p = plans[id]
                      if (p.status === 'infeasible') return null
                      const d = p.days[day]
                      return (
                        <p key={id}>
                          {names[id]} ·{' '}
                          {d.kcal
                            ? d.meals.map((m) => recipe(m.recipe).name).join(' / ') +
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
                : 'Save household'}
            <ArrowRight size={18} />
          </button>
        </>
      )}
    </>
  )
}
