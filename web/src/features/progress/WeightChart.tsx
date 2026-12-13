import { useState } from 'react'
import { Target } from 'lucide-react'
import { precision, shift, type weightSeries } from '../../app/progress'
import { date } from '../../domain/nutrition/schedule'
import type { Profile } from '../../app/household'

type Points = ReturnType<typeof weightSeries>
export const shortDate = (day: string) =>
  date(day).toLocaleString('en-US', { month: 'short', day: 'numeric' })
const ranges = [7, 30, 90, 0]
export function WeightChart({
  points,
  p,
  today,
  select,
}: {
  points: Points
  p: Profile
  today: string
  select: (day: string) => void
}) {
  const [range, setRange] = useState(30)
  const [hover, setHover] = useState('')
  const unit = p.units === 'us' ? 'lb' : 'kg'
  const start = range ? shift(today, 1 - range) : (points[0]?.day ?? today)
  const visible = points.filter((pt) => pt.day >= start)
  const last = visible.at(-1)
  const active = visible.find((pt) => pt.day === hover) ?? last
  const target = Number(p.target)
  const span = date(start).until(date(today)).days
  const x = (day: string) => (span ? (date(start).until(date(day)).days / span) * 100 : 50)
  let min = Infinity,
    max = -Infinity
  for (const r of visible) {
    min = Math.min(min, r.value, r.mean)
    max = Math.max(max, r.value, r.mean)
  }
  const pad = Math.max((max - min) * 0.15, unit === 'lb' ? 0.5 : 0.25)
  const showTarget = target > 0 && target <= max + pad && target >= min - pad
  const low = Math.floor((min - pad) * 10) / 10,
    high = Math.ceil((max + pad) * 10) / 10
  const y = (v: number) => (100 * (high - v)) / (high - low)
  const line = visible
    .map(
      (pt, i) => (!i || shift(visible[i - 1].day, 1) !== pt.day ? 'M' : 'L') + x(pt.day) + ',' + y(pt.mean),
    )
    .join(' ')
  const diff = last && last.mean - visible[0].mean
  const remaining = last && target ? target - last.mean : undefined
  const reached =
    remaining !== undefined &&
    ((p.goal === 'gain_rate' && remaining <= 0) || (p.goal === 'loss_rate' && remaining >= 0))
  return (
    <section className="panel weigh-chart">
      <div className="progress-heading">
        <h2>Weight trend</h2>
        <div className="range-pick" role="group" aria-label="Chart range">
          {ranges.map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={range === n}
              onClick={() => {
                setRange(n)
                setHover('')
              }}
            >
              {n ? n + 'D' : 'All'}
            </button>
          ))}
        </div>
      </div>
      <div className="weight-stats">
        <div>
          Latest
          <strong>
            {last ? precision(last.value) : '—'} <small>{unit}</small>
          </strong>
        </div>
        <div>
          7-day average
          <strong>
            {last ? precision(last.mean) : '—'} <small>{unit}</small>
          </strong>
        </div>
        <div>
          Trend change
          <strong>
            {diff != null && visible.length > 1 ? (diff > 0 ? '+' : '') + precision(diff) : '—'}{' '}
            <small>{unit}</small>
          </strong>
        </div>
      </div>
      {last && active ? (
        <>
          <div className="plot" role="group" aria-label="Weight readings and seven-day average">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="plot-grid" style={{ top: i * 25 + '%' }}>
                <span>{precision(high - (i * (high - low)) / 4, 1)}</span>
              </div>
            ))}
            {showTarget && <div className="target-line" style={{ top: y(target) + '%' }} />}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <path
                fill="none"
                stroke="var(--sea)"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                d={line}
              />
            </svg>
            {visible.map((pt) => (
              <div
                key={pt.day}
                style={{ left: x(pt.day) + '%' }}
                className={'plot-day ' + (active.day === pt.day ? 'highlight' : '')}
              >
                <i style={{ top: y(pt.mean) + '%' }} />
                <button
                  type="button"
                  style={{ top: y(pt.value) + '%' }}
                  aria-label={
                    'Edit ' +
                    pt.day +
                    ', ' +
                    precision(pt.value) +
                    ' ' +
                    unit +
                    ', seven-day average ' +
                    precision(pt.mean) +
                    ' ' +
                    unit
                  }
                  onClick={() => select(pt.day)}
                  onMouseEnter={() => setHover(pt.day)}
                  onMouseLeave={() => setHover('')}
                  onFocus={() => setHover(pt.day)}
                  onBlur={() => setHover('')}
                />
              </div>
            ))}
            {(span ? [0, 0.5, 1] : [0.5]).map((f) => (
              <span className="axis-date" style={{ left: 100 * f + '%' }} key={f}>
                {shortDate(shift(start, Math.round(span * f)))}
              </span>
            ))}
          </div>
          <div className="plot-caption">
            <b>{shortDate(active.day)}</b>
            <span>
              <i />
              {precision(active.value)} {unit}
            </span>
            <span>
              <i />
              {precision(active.mean)} avg · {active.count} {active.count === 1 ? 'day' : 'days'}
            </span>
          </div>
        </>
      ) : (
        <div className="empty-plot">
          <svg viewBox="0 0 360 115" aria-hidden="true">
            <circle cx="181" cy="50" r="34" fill="#f9d681" />
            <path d="M0 76 Q48 54 100 70 T210 70 T360 65 V115 H0Z" fill="#c7edf7" />
            <path d="M0 80 Q42 67 110 86 T231 84 T360 78 V115 H0Z" fill="#8dd5e9" />
            <path d="M0 90 Q40 115 117 97 T246 96 T360 94 V115 H0Z" fill="#2b95b8" />
          </svg>
          {points.length ? (
            <button onClick={() => setRange(0)}>See earlier readings</button>
          ) : (
            <b>Log your first weight to start the chart</b>
          )}
          <span>Each average uses the readings from the past seven calendar days.</span>
        </div>
      )}
      {target > 0 && (
        <div className="target-row">
          <Target size={19} />
          Target {precision(target)} {unit}
          {remaining !== undefined && (
            <span>
              {reached
                ? 'Trend reached target · Review your goal'
                : precision(Math.abs(remaining)) +
                  ' ' +
                  unit +
                  (remaining === 0 ? ' at target' : remaining > 0 ? ' below target' : ' above target')}
            </span>
          )}
        </div>
      )}
    </section>
  )
}
