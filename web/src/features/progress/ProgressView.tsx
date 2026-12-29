import { useCloudMode } from '../sync/mode'
import { useMemo, useState } from 'react'
import { ArrowRight, Settings2, ClipboardPenLine } from 'lucide-react'
import { displayRate, goalNames } from '../../app/household'
import { fmt } from '../../app/sample'
import { weightSeries } from '../../app/progress'
import { type Calendar } from '../../app/calendar'
import { type LocalPlan } from '../../data/localStorageRepository'
import { q } from '../../domain/nutrition/exact'
import { WeightChart } from './WeightChart'
import { DailyLog, LogHistory } from './DailyLog'
import { EnergyReview } from './EnergyReview'
import './progress.css'

export function ProgressView({
  saved,
  member,
  dates,
  edit,
  commit,
  history,
  weighInRequest,
}: {
  saved: LocalPlan
  member: string
  dates: Calendar
  edit: () => void
  history: (day: string, revision?: number) => void
  weighInRequest: number
  commit: (next: LocalPlan, dates: Calendar, done?: () => void) => void
}) {
  const cloud = useCloudMode()
  const p = saved.settings.home.profiles[member]
  const plan = dates.weeks[0].plans[member]
  const today = plan.dates[dates.todayIndex]
  // An accepted weigh-in tap targets today even if Progress was already open.
  // Keeping the same DailyLog key preserves an in-progress entry for today.
  const [selection, setSelection] = useState<{ day: string; request: number }>()
  const day = selection?.request === weighInRequest ? selection.day : today
  const log = saved.journals[member]
  const points = useMemo(() => weightSeries(log ?? {}, p.units, today), [log, p.units, today])
  const select = (d: string) => {
    setSelection({ day: d, request: weighInRequest })
    document.getElementById('daily-entry')?.scrollIntoView?.({ block: 'center' })
  }
  if (plan.status === 'infeasible') return null
  const journal = log ?? {}
  const unit = p.units === 'us' ? 'lb' : 'kg'
  return (
    <>
      <div className="page-title progress-title">
        <div>
          <div className="kicker">
            {saved.configured ? p.name : 'Sample plan'} · {goalNames[p.goal]}
            {['loss_rate', 'gain_rate'].includes(p.goal) ? ' ' + displayRate(p) + ' ' + unit + '/week' : ''}
          </div>
          <h1>Progress</h1>
          <p>
            {fmt(Math.round(q(plan.energy.average).valueOf()))} kcal/day this week
            {p.weight ? ' · Start ' + p.weight + ' ' + unit : ''}
          </p>
        </div>
        {saved.configured && (
          <div className="progress-tools">
            <button type="button" className="secondary" onClick={() => history(day)}>
              Plan history
            </button>
            <button type="button" className="primary quick-log" onClick={() => select(today)}>
              <ClipboardPenLine size={16} />
              Log today
            </button>
            <button type="button" className="secondary" onClick={edit}>
              <Settings2 size={17} />
              {saved.draft ? 'Resume setup' : 'Edit goal'}
            </button>
          </div>
        )}
      </div>
      {!saved.configured ? (
        <div className="panel start-tracking">
          <h2>Track your own progress</h2>
          <p className="muted">
            Save your household to start a personal weight chart and record daily intake. Each adult plan
            keeps its own history.
          </p>
          <button className="primary" onClick={edit}>
            {saved.draft ? 'Resume setup' : 'Set up household'}
            <ArrowRight size={18} />
          </button>
        </div>
      ) : (
        <>
          <p className="progress-privacy">
            {cloud
              ? 'Synced with your household. Signed-in devices can see all adults’ weights and intake.'
              : 'Saved in this browser only. Anyone using this browser profile can see all adults’ weights and intake.'}
          </p>
          <div className="progress-grid">
            <WeightChart points={points} p={p} today={today} select={select} />
            <DailyLog
              history={history}
              key={day}
              p={p}
              journal={journal}
              select={select}
              today={today}
              day={day}
              planned={plan.days[dates.todayIndex].kcal}
              revision={saved.revision}
              commit={(updated, done) =>
                commit({ ...saved, journals: { ...saved.journals, [member]: updated } }, dates, done)
              }
            />
            <EnergyReview
              plan={saved}
              member={member}
              today={today}
              average={plan.energy.average}
              select={select}
              apply={(settings, dates) => commit({ ...saved, settings }, dates)}
            />
            <LogHistory journal={journal} p={p} select={select} />
          </div>
        </>
      )}
    </>
  )
}
