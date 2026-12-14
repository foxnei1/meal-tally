import { useState } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { displayRate, type Profile, weeklyLoss } from '../../app/household'
import { inputFor, mass, precision, updateJournal, type Journal, type LogInput } from '../../app/progress'
import { fmt } from '../../app/sample'
import { storageMessage } from '../../data/localStorageRepository'
import { Field } from '../household/Fields'
import { shortDate } from './WeightChart'

type Props = {
  p: Profile
  journal: Journal
  day: string
  today: string
  planned: number
  history: (day: string, revision?: number) => void
  revision: number
  select: (day: string) => void
  commit: (j: Journal, done: () => void) => void
}
export function DailyLog({ p, journal, day, today, planned, revision, select, commit, history }: Props) {
  const current = journal[day]
  const [entry, setEntry] = useState(() => inputFor(journal, p, day, today))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [remove, setRemove] = useState(false)
  const unit = p.units === 'metric' ? 'kg' : 'lb'
  const original = current?.intake.status === 'as_planned' ? Number(current.intake.revision) : undefined
  const asSaved = current?.intake.status === 'as_planned' ? current.intake.kcal : null
  const rate = weeklyLoss(p)
  const change = (edits: Partial<LogInput>) => {
    setMessage('')
    setError('')
    setRemove(false)
    setEntry({ ...entry, ...edits })
  }
  function save(deleting = false) {
    try {
      const log = deleting ? { ...journal } : updateJournal(journal, p, entry, today, planned, revision)
      if (deleting) delete log[day]
      setMessage('')
      commit(log, () => {
        setEntry(inputFor(log, p, day, today))
        setError('')
        setMessage((deleting ? 'Removed entry for ' : 'Saved entry for ') + shortDate(day))
        setRemove(false)
      })
    } catch (e) {
      setMessage('')
      setError(storageMessage(e))
    }
  }
  const previousGoal =
    current?.weightLb != null && current.goalLoss != null && !inputFor(journal, p, day, today).confirmGoal
  return (
    <form
      className="panel daily-log"
      id="daily-entry"
      aria-label="Daily check-in"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="progress-heading">
        <h2>Daily check-in</h2>
        {day !== today && (
          <button type="button" className="text-link" onClick={() => select(today)}>
            Go to today
          </button>
        )}
      </div>
      <div className="log-fields">
        <label className="field">
          Date
          <input
            required
            type="date"
            max={today}
            value={day}
            onChange={(e) => {
              const v = e.target.value
              if (v && v <= today && v >= '0001-01-01') select(v)
            }}
          />
        </label>
        <Field
          label={'Morning weight (' + unit + ')'}
          value={entry.weight}
          placeholder="Optional"
          onChange={(weight) => change({ weight })}
        />
        <label className="field">
          Daily intake
          <select value={entry.kind} onChange={(e) => change({ kind: e.target.value as LogInput['kind'] })}>
            <option value="untracked">Untracked</option>
            {(day === today || asSaved != null) && (
              <option value="as_planned">
                {asSaved != null ? 'Saved plan' : 'As planned'} · {fmt(asSaved ?? planned)} kcal
              </option>
            )}
            <option value="adjusted">Enter actual calories</option>
            <option value="replaced">Different meals</option>
          </select>
        </label>
        {(entry.kind === 'adjusted' || entry.kind === 'replaced') && (
          <Field
            label="Actual intake (kcal)"
            value={entry.calories}
            onChange={(calories) => change({ calories })}
          />
        )}
      </div>
      {entry.weight && rate !== null && (
        <label className="log-check">
          <input
            type="checkbox"
            checked={entry.confirmGoal}
            onChange={(e) => change({ confirmGoal: e.target.checked })}
          />
          <span>
            {rate === 0
              ? 'My goal was to maintain my weight on this date.'
              : 'My goal on this date was to ' +
                (p.goal === 'gain_rate' ? 'gain ' : 'lose ') +
                displayRate(p) +
                ' ' +
                unit +
                ' per week.'}
            {previousGoal && !entry.confirmGoal ? ' The earlier goal stays on record.' : ''}
          </span>
        </label>
      )}
      {original !== undefined && (
        <button type="button" className="text-link" onClick={() => history(day, original)}>
          View original portions · #{original}
        </button>
      )}
      <p className="log-hint">
        Confirm intake only after the day is complete. A fast counts as zero only when confirmed.
      </p>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="saved-log" role="status">
          <Check size={17} />
          {message}
        </p>
      )}
      {remove ? (
        <div className="confirm-delete">
          <b>Remove weight and intake for {shortDate(day)}?</b>
          <button type="button" onClick={() => setRemove(false)}>
            Keep
          </button>
          <button type="button" onClick={() => save(true)}>
            Remove
          </button>
        </div>
      ) : (
        <div className="log-actions">
          <button className="primary" type="submit">
            {current ? <Pencil size={17} /> : <Plus size={19} />}
            {current ? 'Update entry' : 'Save entry'}
          </button>
          {current && (
            <button
              type="button"
              className="remove-log"
              aria-label="Delete entry"
              onClick={() => setRemove(true)}
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      )}
    </form>
  )
}

export function LogHistory({
  journal,
  p,
  select,
}: {
  journal: Journal
  p: Profile
  select: (day: string) => void
}) {
  const [count, setCount] = useState(7)
  const entries = Object.entries(journal).sort(([a], [b]) => b.localeCompare(a))
  return (
    <section className="panel log-history">
      <div className="progress-heading">
        <h2>History</h2>
        <span>
          {entries.length} {entries.length === 1 ? 'day' : 'days'}
        </span>
      </div>
      {entries.length === 0 ? (
        <p className="muted">
          Your saved weights and daily totals will appear here. Select a date to make a correction.
        </p>
      ) : (
        <>
          <div className="history-row history-label">
            <span>Date</span>
            <span>Weight</span>
            <span>Intake</span>
          </div>
          {entries.slice(0, count).map(([d, { weightLb, intake }]) => (
            <button
              type="button"
              key={d}
              className="history-row"
              aria-label={'Edit entry for ' + d}
              onClick={() => select(d)}
            >
              <span>
                {shortDate(d)}
                <small>{d.slice(0, 4)}</small>
              </span>
              <span>
                {weightLb != null
                  ? precision(mass(weightLb, p.units)) + (p.units === 'us' ? ' lb' : ' kg')
                  : '—'}
              </span>
              <span>
                {intake.status === 'untracked' ? '—' : fmt(intake.kcal) + ' kcal'}
                <small>
                  {intake.status === 'as_planned'
                    ? 'As planned'
                    : intake.status === 'untracked'
                      ? 'Untracked'
                      : 'Entered'}
                </small>
              </span>
              <Pencil size={15} />
            </button>
          ))}
          {entries.length > count && (
            <button className="text-link" type="button" onClick={() => setCount(count + 14)}>
              Show earlier entries
            </button>
          )}
        </>
      )}
    </section>
  )
}
