import { RefeedBreakfast } from '../../components/RefeedBreakfast'
import { hours, limitSummary } from '../../app/sample'
import { useNames } from '../../app/names'
import { useMemo, useState } from 'react'
import { ArrowRight, Clock3, CookingPot, Moon, Zap } from 'lucide-react'
import { fmt, weekdays, type Adult, type RememberedDays } from '../../app/sample'
import { dateRange, plannedGap, type PlannedWeek } from '../../app/calendar'
import { catalogFor } from '../../domain/catalog/library'
import { windows, Toggle } from '../../components/ScheduleControls'
import { preview } from '../../domain/nutrition/schedule'
import { solve } from '../../domain/nutrition/household'
import type { Member, Week } from '../../domain/nutrition/types'
import { reviewMessages } from './review'
import { TargetsChart } from './WeekView'

type Event = 'fast' | 'feast' | 'refeed'
const events: Event[] = ['fast', 'feast', 'refeed']
const eventNames = { fast: 'Fast day', feast: 'Feast day', refeed: 'Refeed day' }
export function ScheduleView({
  member,
  weeks,
  weekIndex,
  select,
  apply,
  rescue,
  back,
}: {
  member: Adult
  weeks: PlannedWeek[]
  weekIndex: number
  select: (id: Adult) => void
  apply: (week: Week, days: RememberedDays) => void
  rescue: (week: Week, days: RememberedDays) => void
  back: () => void
}) {
  const names = useNames()
  const { week, remembered } = weeks[weekIndex]
  const [draft, setDraft] = useState(week)
  const [conflict, setConflict] = useState<{ member: Adult; text: string } | null>(null)
  const [last, setLast] = useState(remembered)
  const p = draft.members[member]
  const result = useMemo(() => solve(catalogFor(draft.editions), draft), [draft])
  const plan = result.plans[member],
    gap = plannedGap(weeks, weekIndex, member, plan)
  function change(fields: Partial<Member>) {
    setConflict(null)
    const next = { ...p, ...fields }
    const days = new Map<number, string>()
    for (const key of events) {
      const n = key === 'refeed' && next.refeed === undefined ? 2 : next[key]
      if (n == null) continue
      if (days.has(n)) {
        setConflict({
          member,
          text: `${weekdays[n]} cannot be both the ${days.get(n)} and the ${eventNames[key].toLowerCase()}. Choose another day.`,
        })
        return
      }
      days.set(n, eventNames[key].toLowerCase())
    }
    const candidate = { ...draft, members: { ...draft.members, [member]: next } }
    const validation = preview(candidate)
    if (validation.status === 'invalid') {
      setConflict({
        member,
        text:
          validation.reason.code === 'INVALID_LOCAL_TIME'
            ? 'That window crosses a missing or repeated local time during the clock change. Choose another start time.'
            : validation.reason.code === 'BREAKFAST_ORDER'
              ? 'Breakfast must be earlier than Meal 1. Change the breakfast time or turn it off first.'
              : 'Those settings conflict. Choose another day or time.',
      })
      return
    }
    for (const key of events)
      if (fields[key] != null) setLast({ ...last, [member]: { ...last[member], [key]: fields[key] } })
    setDraft(candidate)
  }
  const blocked = result.status === 'infeasible' || result.status === 'search_incomplete'
  const review = result.status === 'approximate'
  return (
    <>
      <div className="page-title">
        <div className="kicker">{dateRange(plan.dates)}</div>
        <h1>My schedule</h1>
        <p className="muted">Changes apply to this week only.</p>
      </div>
      <div className="columns editor">
        <section className="panel controls">
          <div className="segmented adult-switch">
            {Object.keys(week.members).map((id) => (
              <button
                key={id}
                aria-pressed={member === id}
                onClick={() => {
                  select(id)
                  setConflict(null)
                }}
              >
                {names[id]}
              </button>
            ))}
          </div>
          <div className="control">
            <span className="glyph blue">
              <Clock3 />
            </span>
            <div>
              <strong>Daily 18:6</strong>
              {p.daily_18_6 ? (
                <select
                  aria-label="Daily eating window"
                  value={p.window_start}
                  onChange={(e) => change({ window_start: e.target.value })}
                >
                  {windows.map((w) => (
                    <option key={w.time} value={w.time}>
                      {w.label}
                    </option>
                  ))}
                </select>
              ) : (
                <small>Flexible meal times</small>
              )}
            </div>
            <Toggle
              label="Daily 18:6"
              on={!!p.daily_18_6}
              toggle={() => change({ daily_18_6: !p.daily_18_6 })}
            />
          </div>
          {events.map((key) => {
            const active = p[key] != null,
              Icon = key === 'fast' ? Moon : key === 'feast' ? CookingPot : Zap
            return (
              <div key={key} className="event">
                <div className="control">
                  <span className={'glyph ' + key}>
                    <Icon />
                  </span>
                  <div>
                    <strong>{eventNames[key]}</strong>
                    <small>{active ? weekdays[p[key]!] : 'Off'}</small>
                  </div>
                  <Toggle
                    on={active}
                    label={eventNames[key]}
                    toggle={() => {
                      if (active && key === 'refeed')
                        setLast({ ...last, [member]: { ...last[member], refeed: p.refeed! } })
                      change({ [key]: active ? null : (last[member][key] ?? 2) })
                    }}
                  />
                </div>
                <div className="weekday-picker" role="group" aria-label={eventNames[key] + ' weekday'}>
                  {weekdays.map((name, i) => (
                    <button
                      key={i}
                      aria-pressed={p[key] === i}
                      aria-label={name}
                      onClick={() => change({ [key]: i })}
                    >
                      {name.slice(0, 2)}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}

          <RefeedBreakfast value={p} exclude={p.exclude} change={(breakfast) => change({ breakfast })} />
          {conflict?.member === member && (
            <p role="alert" className="notice">
              {conflict.text}
            </p>
          )}
        </section>
        <section className="panel preview" aria-live="polite">
          <div className="kicker">{names[member]} · Weekly target</div>
          <h2>{fmt(plan.energy.budget)} kcal</h2>
          <TargetsChart plan={plan} person={p} />
          <p className="muted">
            {gap
              ? `${gap.hours}h planned gap from ${gap.from} to ${gap.to}.`
              : p.daily_18_6
                ? hours(plan)
                : 'Meal times are flexible on eating days.'}
          </p>
          {plan.limits && <p className="limit-note">{limitSummary(plan)}</p>}
          {result.bags.length > 0 && (
            <p className="muted">{result.bags.length} prep bags for the household this week.</p>
          )}
          {reviewMessages(result.plans, names).map((t) => (
            <p className="notice" key={t}>
              {t}
            </p>
          ))}
          {blocked && (
            <button type="button" className="primary" onClick={() => rescue(draft, last)}>
              Regenerate meal plan
            </button>
          )}
          <button disabled={blocked} className="primary" onClick={() => apply(draft, last)}>
            {review
              ? 'Accept shortfalls and apply'
              : Object.values(result.plans).some((p) =>
                    p.warnings.some((w) => w.code === 'LIMIT_SHORTFALL'),
                  )
                ? 'Acknowledge and apply'
                : 'Use schedule'}
            <ArrowRight size={19} />
          </button>
          <button className="cancel" onClick={back}>
            Cancel
          </button>
        </section>
      </div>
    </>
  )
}
