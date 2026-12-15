import { ArrowRight, Moon, Sun, Zap } from 'lucide-react'
import { dailyName, dateRange } from '../../app/calendar'
import { dayType, fmt, mealCalories, weekdays } from '../../app/sample'
import { Waves } from '../../components/PageShell'
import type { Day, Member, Plan } from '../../domain/nutrition/types'

function Ring({ day }: { day: Day }) {
  const values = mealCalories(day)
  const colors = ['#fffffb', '#85dbfc', '#ffda83', '#93eed2']
  let offset = 0
  return (
    <div className="ring">
      <svg viewBox="0 0 130 130" role="img" aria-label="Planned calories by meal">
        {values.map((kcal, i) => {
          const start = offset
          const pct = (kcal * 100) / day.kcal
          offset += pct
          return (
            <circle
              key={i}
              cx="65"
              cy="65"
              r="54"
              fill="none"
              pathLength="100"
              stroke={colors[i]}
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${Math.max(0, pct - 4.4)} 100`}
              strokeDashoffset={-start}
              transform="rotate(-84 65 65)"
            />
          )
        })}
      </svg>
      <span>
        <b>{values.length}</b>meals
      </span>
    </div>
  )
}

export function Badge({ person, index }: { person: Member; index: number }) {
  const type = dayType(person, index)
  const Icon = type === 'Fast' ? Moon : type === 'Refeed' ? Zap : Sun
  return (
    <span className={'badge ' + type}>
      <Icon size={14} />
      {type} day
    </span>
  )
}

export function Summary({
  plan,
  gapHours,
  person,
  day,
  setDay,
  week,
}: {
  plan: Plan
  gapHours?: number
  person: Member
  day: number
  setDay: (d: number) => void
  week: () => void
}) {
  if (plan.status === 'infeasible') return null
  const d = plan.days[day]
  return (
    <div className="hero">
      <Waves />
      <div className="wrap hero-content">
        <section className="daily-stats" aria-label="Daily nutrition" aria-live="polite">
          <div>
            <div className="hero-label">
              <span className="kicker">
                {dailyName(plan.dates[day])}
                <span className="mobile-type"> · {dayType(person, day)}</span>
              </span>
              <Badge person={person} index={day} />
            </div>
            {d.kcal ? (
              <>
                <div className="energy">
                  {fmt(d.kcal)}
                  <small>kcal</small>
                </div>
                <div className="macros">
                  {Math.round(d.protein_mg / 1000)} g protein <i /> {Math.round(d.fiber_mg / 1000)} g fiber
                </div>
              </>
            ) : (
              <>
                <div className="energy empty-day">Full fast</div>
                <div className="macros">{gapHours ? gapHours + ' hours planned' : 'No meal times'}</div>
              </>
            )}
          </div>
          {d.kcal ? <Ring day={d} /> : <Moon size={74} />}
        </section>
        <section className="day-picker" aria-label="Select day">
          <div>
            <strong>{dateRange(plan.dates)}</strong>
            <button onClick={week}>
              View week <ArrowRight size={16} />
            </button>
          </div>
          <div className="dates">
            {weekdays.map((name, i) => (
              <button
                key={name}
                aria-label={dailyName(plan.dates[i])}
                aria-pressed={day === i}
                onClick={() => setDay(i)}
              >
                {name.slice(0, 3)}
                <b>{Number(plan.dates[i].slice(-2))}</b>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
