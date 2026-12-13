import { useMemo, useState } from 'react'
import { ArrowRight, ChartNoAxesCombined } from 'lucide-react'
import { calendar, dateRange, type Calendar, type Settings } from '../../app/calendar'
import { namesOf, weeklyLoss } from '../../app/household'
import { mass, precision, shift, suggestion, trend } from '../../app/progress'
import { fmt } from '../../app/sample'
import { type LocalPlan, storageMessage } from '../../data/localStorageRepository'
import { q } from '../../domain/nutrition/exact'
import type { Amount } from '../../domain/nutrition/types'
import { reviewMessages } from '../planner/review'
import { shortDate } from './WeightChart'

export function EnergyReview({
  plan,
  member,
  today,
  average,
  select,
  apply,
}: {
  plan: LocalPlan
  member: string
  today: string
  average: Amount
  select: (day: string) => void
  apply: (settings: Settings, dates: Calendar) => void
}) {
  const [skip, setSkip] = useState(false)
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState('')
  const { settings } = plan
  const p = settings.home.profiles[member]
  const journal = plan.journals[member]
  const analysis = useMemo(() => trend(journal ?? {}, today, skip), [journal, today, skip])
  const { window: w, missing_intake, missing_weights } = analysis
  const proposed = suggestion(journal ?? {}, p, today, average, analysis)
  const unit = p.units === 'us' ? 'lb' : 'kg'
  const recent = Object.keys(p.adjustments).sort().at(-1)
  function missing(label: string, days: string[]) {
    if (!days.length) return null
    return (
      <div className="missing-days">
        <b>{label}</b>
        {days.map((d) =>
          d <= today ? (
            <button
              type="button"
              key={d}
              aria-label={'Log ' + label.toLowerCase() + ' for ' + d}
              onClick={() => select(d)}
            >
              {shortDate(d)}
            </button>
          ) : (
            <span key={d}>{shortDate(d)}</span>
          ),
        )}
      </div>
    )
  }
  const comparison =
    proposed &&
    (p.goal === 'maintain'
      ? proposed.delta > 0
        ? 'You lost weight each week while aiming to maintain.'
        : 'You gained weight each week while aiming to maintain.'
      : p.goal === 'gain_rate'
        ? proposed.delta > 0
          ? 'Your weekly gain was below your goal.'
          : 'Your weekly gain exceeded your goal.'
        : proposed.delta > 0
          ? 'Your weekly loss exceeded your goal.'
          : 'Your weekly loss was below your goal.')
  return (
    <section className="panel energy-review">
      <div className="progress-heading">
        <h2>Calorie review</h2>
        <ChartNoAxesCombined size={23} />
      </div>
      {recent && (
        <p className="approval-note" role="status">
          Approved change · {p.adjustments[recent] > 0 ? '+' : ''}
          {p.adjustments[recent]} kcal/day from {recent}
        </p>
      )}
      <p className="muted">
        A review uses four weights seven days apart and 21 confirmed days of intake. A suggestion requires
        three weekly changes more than {p.units === 'metric' ? 'about 0.23 kg' : '0.5 lb'} from the same
        goal in one direction.
      </p>
      <div className="coverage">
        {[
          { label: 'Weekly weights', missing: missing_weights.length, total: 4 },
          { label: 'Intake days', missing: missing_intake.length, total: 21 },
        ].map(({ label, missing, total }) => (
          <div key={label}>
            <span>
              {label}
              <b>
                {total - missing} / {total}
              </b>
            </span>
            <progress aria-label={label} value={total - missing} max={total} />
          </div>
        ))}
      </div>
      {(missing_weights.length > 0 || missing_intake.length > 0) && (
        <details>
          <summary>Dates needed for the latest review</summary>
          {missing('Weight', missing_weights)}
          {missing('Intake', missing_intake)}
        </details>
      )}
      {w && q(w.estimated_kcal_per_day).lte(0) && (
        <p className="notice">
          These entries don’t give a usable maintenance estimate. Check your weights and confirmed calories.
        </p>
      )}
      {w && q(w.estimated_kcal_per_day).gt(0) && (
        <div className="estimate-info">
          <div className="kicker">{dateRange([w.start, w.end])}</div>
          <h3>{fmt(Math.round(q(w.estimated_kcal_per_day).valueOf()))} kcal/day estimated maintenance</h3>
          <p>
            {fmt(w.confirmed_kcal)} kcal confirmed through {shortDate(shift(w.end, -1))} ·{' '}
            {precision(mass(w.change_lb, p.units))} {unit} change
          </p>
          <p>
            Weekly changes{' '}
            {w.weekly_losses_lb.map((x) => precision(-mass(x, p.units)) + ' ' + unit).join(' / ')}
          </p>
          <p>Weight fluctuations and intake estimates can affect this result.</p>
          <details>
            <summary>How the estimate works</summary>
            <p>
              We divide confirmed calories by 21, then subtract 3,500 kcal per pound gained over those 21
              days, also divided by 21. A loss adds to the estimate. This is a{' '}
              <a
                href="https://www.niddk.nih.gov/health-information/professionals/diabetes-discoveries-practice/nih-body-weight-planner"
                target="_blank"
                rel="noreferrer"
              >
                rough planning estimate
              </a>
              .
            </p>
            <p>
              Any proposed change is limited to 100 kcal per day and starts next Sunday after approval.
              Check with a clinician if you have health concerns.
            </p>
          </details>
          {!proposed && (
            <b>
              {weeklyLoss(p) === null
                ? 'Select a weight goal to enable suggestions.'
                : 'No calorie change suggested.'}
            </b>
          )}
        </div>
      )}
      <label className="log-check">
        <input
          type="checkbox"
          checked={skip}
          onChange={(e) => {
            setSkip(e.target.checked)
            setPreview(false)
          }}
        />
        Exclude the first seven days from this review
      </label>
      {proposed && (
        <div className="calorie-proposal">
          <div className="kicker">Optional change · {shortDate(proposed.start)}</div>
          <h3>
            {fmt(Math.round(q(average).valueOf()))} → {fmt(Math.round(proposed.next))} kcal/day
          </h3>
          <p>
            {comparison} The intake estimate supports a {Math.abs(proposed.delta)} kcal/day{' '}
            {proposed.delta > 0 ? 'increase' : 'decrease'}.
          </p>
          {plan.draft ? (
            <p>Finish or discard your household draft before reviewing this change.</p>
          ) : !preview ? (
            <button className="primary" onClick={() => setPreview(true)}>
              Preview change <ArrowRight size={17} />
            </button>
          ) : (
            <Preview
              settings={settings}
              today={today}
              start={proposed.start}
              profile={proposed.profile}
              member={member}
              cancel={() => {
                setError('')
                setPreview(false)
              }}
              approve={(settings, dates) => {
                try {
                  apply(settings, dates)
                  setPreview(false)
                  setError('')
                } catch (e) {
                  setError(storageMessage(e))
                }
              }}
            />
          )}
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function Preview({
  settings,
  member,
  today,
  profile,
  start,
  approve,
  cancel,
}: {
  settings: Settings
  member: string
  today: string
  profile: Settings['home']['profiles'][string]
  start: string
  approve: (settings: Settings, dates: Calendar) => void
  cancel: () => void
}) {
  const result = useMemo(() => {
    try {
      const home = { ...settings.home, profiles: { ...settings.home.profiles, [member]: profile } }
      const next = { ...settings, home }
      const weeks = calendar(start, next).weeks
      const problems = weeks.flatMap((w) => reviewMessages({ [member]: w.plans[member] }, namesOf(home)))
      const blocked = weeks.some((w) => w.status === 'infeasible' || w.plans[member].warnings.length > 0)
      return { next, weeks, problems, blocked }
    } catch {
      return null
    }
  }, [settings, member, profile, start])
  return (
    <div className="proposal-preview">
      {result?.weeks.map(({ plans }) => {
        const plan = plans[member]
        return (
          <div key={plan.dates[0]}>
            <b>{dateRange(plan.dates)}</b>
            <span>
              {fmt(plan.energy.budget)} kcal ·{' '}
              {plan.status === 'optimal'
                ? 'Fits targets'
                : plan.status === 'approximate'
                  ? 'Review shortfalls'
                  : 'No match'}
            </span>
          </div>
        )
      })}
      {result?.problems.map((message, i) => (
        <p key={i}>{message}</p>
      ))}
      {!result || result.blocked ? (
        <p>This change needs a different menu or a review of your targets. Your plan stays unchanged.</p>
      ) : (
        <>
          <p>
            Updates {profile.name}’s portions from {start} onward. This week and all logged entries stay
            unchanged.
          </p>
          <button className="primary" onClick={() => approve(result.next, calendar(today, result.next))}>
            {result.problems.length ? 'Accept shortfalls and approve' : 'Approve change'}
          </button>
        </>
      )}
      <button className="text-link" onClick={cancel}>
        Cancel
      </button>
    </div>
  )
}
