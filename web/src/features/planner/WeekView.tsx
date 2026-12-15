import type { OpenSwap } from '../../app/swaps'
import { useNames } from '../../app/names'
import { ArrowLeftRight, ArrowRight, ChevronRight, Clock3, History, Moon, RefreshCw } from 'lucide-react'
import { dateRange, type PlannedWeek } from '../../app/calendar'
import {
  dayType,
  fmt,
  hours,
  limitSummary,
  localTime,
  recipe,
  weekdays,
  type Adult,
} from '../../app/sample'
import { Plate } from './Meals'
import { Upcoming } from './Upcoming'
import type { Member, Plan } from '../../domain/nutrition/types'
import { Badge } from './Summary'
import { reviewMessages } from './review'

export function TargetsChart({ plan, person }: { plan: Plan; person: Member }) {
  const max = Math.max(...plan.targets)
  return (
    <div className="chart" aria-label="Daily calorie targets">
      {plan.targets.map((value, i) => (
        <div className={dayType(person, i)} key={i}>
          <b>{value}</b>
          <span style={{ height: Math.max(3, (value / max) * 82) }} />
          {weekdays[i].slice(0, 3)}
        </div>
      ))}
    </div>
  )
}

const periods = ['This week', 'Next week', 'In 2 weeks']

export function WeekView({
  weeks,
  member,
  weekIndex,
  todayIndex,
  upcoming,
  showWeek,
  showUpcoming,
  choose,
  edit,
  regenerate,
  history,
  swap,
}: {
  weeks: PlannedWeek[]
  member: Adult
  weekIndex: number
  todayIndex: number
  upcoming: boolean
  showWeek: (index: number) => void
  showUpcoming: () => void
  choose: (index: number, day: number) => void
  edit: () => void
  regenerate: () => void
  history: () => void
  swap: OpenSwap
}) {
  const names = useNames()
  const { week, plans } = weeks[weekIndex]
  const plan = plans[member]
  const person = week.members[member]
  if (plan.status === 'infeasible') return null
  const days = weeks
    .flatMap(({ plans }, index) => plans[member].dates.map((iso, day) => ({ iso, index, day })))
    .slice(todayIndex + 1, todayIndex + 15)
  const dates = upcoming ? days.map((d) => d.iso) : plan.dates
  return (
    <>
      <div className="page-title plan-title">
        <div>
          <div className="kicker">{dateRange(dates)}</div>
          <h1>{upcoming ? 'Next 14 days' : periods[weekIndex]}</h1>
        </div>
        <div className="segmented periods" role="group" aria-label="Plan dates">
          {periods.map((label, i) => (
            <button key={label} aria-pressed={!upcoming && weekIndex === i} onClick={() => showWeek(i)}>
              {label}
            </button>
          ))}
          <button aria-pressed={upcoming} onClick={showUpcoming}>
            Next 14 days
          </button>
        </div>
      </div>
      {upcoming ? (
        <Upcoming swap={swap} days={days} weeks={weeks} member={member} choose={choose} />
      ) : (
        <div className="columns">
          <section className="panel">
            <h2>{fmt(plan.energy.budget)} kcal</h2>
            <p className="muted">Weekly target · {plan.targets.filter(Boolean).length} eating days</p>
            <TargetsChart plan={plan} person={person} />
            <p className="meta">
              <Clock3 size={17} />
              {hours(plan)} · {names[member]}
            </p>
            {plan.limits && <p className="limit-note">{limitSummary(plan)}</p>}
            {reviewMessages({ [member]: plan }, names).map((t) => (
              <p className="notice" key={t}>
                {t}
              </p>
            ))}
            <button className="primary" onClick={edit}>
              Edit my schedule <ArrowRight size={19} />
            </button>
            <button className="swap-link" onClick={regenerate}>
              <RefreshCw size={17} /> Regenerate meal plan
            </button>
            <button
              className="swap-link"
              onClick={() => swap(weekIndex, weekIndex === 0 ? todayIndex : 0, 2)}
            >
              <ArrowLeftRight size={17} />
              Swap a meal
            </button>
            <button className="swap-link" onClick={history}>
              <History size={17} /> Plan history
            </button>
          </section>
          <section className="panel week-list">
            <div className="section-heading">
              <h2>Daily plan</h2>
              <span>Planned / target kcal</span>
            </div>
            {plan.days.map((day, i) => (
              <button key={i} onClick={() => choose(weekIndex, i)}>
                <span className="weekday">
                  {weekdays[i].slice(0, 3)}
                  <b>{Number(plan.dates[i].slice(-2))}</b>
                </span>
                {day.meals.length ? (
                  <Plate id={day.meals[2].recipe} />
                ) : (
                  <span className="fast-icon">
                    <Moon size={22} />
                  </span>
                )}
                <span className="week-dish">
                  {day.meals.length ? recipe(day.meals[2].recipe, week.editions).name : 'Full fast'}
                  {day.meals[2] && day.meals[2].recipe !== week.menu[i][2] && (
                    <small>Household · {recipe(week.menu[i][2], week.editions).name}</small>
                  )}
                  <small className="mobile-type">{dayType(person, i)} day</small>
                  {day.meals[3] && (
                    <small>
                      Breakfast · {localTime(plan.schedule.meal_times[i][3])} ·{' '}
                      {recipe(day.meals[3].recipe, week.editions).name}
                    </small>
                  )}
                  {day.meals.map(
                    (m, slot) =>
                      m.count === 2 && (
                        <small key={slot}>{slot === 0 ? 'Meal 1' : 'Snack'} · 2 servings</small>
                      ),
                  )}
                  <small>
                    {day.kcal
                      ? `${Math.round(day.protein_mg / 1000)} g protein · ${Math.round(day.fiber_mg / 1000)} g fiber`
                      : 'No meals for ' + names[member]}
                  </small>
                </span>
                <Badge person={person} index={i} />
                <span className="planned">
                  {fmt(day.kcal)} <small>/ {fmt(plan.targets[i])}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            <div className="total">
              <strong>Week total</strong>
              <strong>
                {fmt(plan.weekly_kcal)} / {fmt(plan.energy.budget)} kcal
              </strong>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
