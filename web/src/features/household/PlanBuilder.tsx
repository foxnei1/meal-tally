import { useEffect, useRef, useState } from 'react'
import { CalendarDays, RefreshCw, Repeat2, Scale } from 'lucide-react'
import { dateRange } from '../../app/calendar'
import { regenerate, type Proposal, type RegenerateOptions } from '../../app/regenerate'
import { previewSwap, withSwap, type Selection } from '../../app/swaps'
import { canSuggest, swapStatus } from '../../app/preferences'
import { Review } from './Review'
import './builder.css'

const modes = [
  ['portions', 'Recalculate portions', 'Keep the same dishes', Scale],
  ['week', 'New week', 'Only the selected dates', CalendarDays],
  ['rotation', 'New rotation', 'Repeat every three weeks', Repeat2],
] as const

export function PlanBuilder({
  base,
  initialWeek,
  save,
  saveDraft,
  cancel,
}: {
  base: Proposal
  initialWeek?: number
  save: (plan: Proposal) => void
  saveDraft?: (plan: Proposal) => void
  cancel?: () => void
}) {
  const standalone = initialWeek !== undefined
  const [scope, setScope] = useState<RegenerateOptions['scope']>(standalone ? 'week' : 'rotation')
  const [week, setWeek] = useState(initialWeek ?? 0)
  const [keep, setKeep] = useState(true)
  const [ratings, setRatings] = useState(true)
  const [seconds, setSeconds] = useState(true)
  const [preview, setPreview] = useState<Proposal>()
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const worker = useRef<Worker | null>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const before = base.dates.weeks
  const blocked = before.some((w) => w.status === 'infeasible')
  const result = preview ?? base
  const unresolved = result.dates.weeks.some((w) => w.status === 'infeasible')
  const marked = result.dates.weeks.flatMap((w, index) =>
    w.plans[w.week.lead].dates.filter((_, day) => {
      const old = before[index].week
      return (
        w.week.menu[day].some((key, i) => key !== old.menu[day][i]) ||
        Object.keys(w.week.members).some((id) =>
          w.week.members[id].menu?.[day].some(
            (key, i) =>
              (i !== 2 || w.week.members[id].mode !== 'dinner_only') &&
              key !== old.members[id].menu?.[day][i],
          ),
        )
      )
    }),
  )
  const pinned = base.settings.swaps?.some((s) =>
    before.some((w, i) => (scope !== 'week' || week === i) && w.plans[w.week.lead].dates.includes(s.day)),
  )
  useEffect(() => () => worker.current?.terminate(), [])
  const showing = !!preview
  useEffect(() => {
    if (showing) status.current?.scrollIntoView?.({ block: 'start' })
  }, [showing])
  function revise(selection: Selection, key: string) {
    if (!preview) return
    const weeks = preview.dates.weeks.slice()
    const data = weeks[selection.index]
    const after = previewSwap(data, selection, key)
    if (!canSuggest(swapStatus(after, data))) return
    weeks[selection.index] = after
    setPreview({
      settings: withSwap(preview.settings, data, selection, key),
      dates: { ...preview.dates, weeks },
    })
  }
  function reset() {
    setPreview(undefined)
    setError('')
  }
  function run(mode: RegenerateOptions['scope']) {
    if (running) return
    const options = { scope: mode, week, keepSwaps: keep, allowSeconds: seconds, useRatings: ratings }
    setPreview(undefined)
    setRunning(true)
    setError('')
    function finish(value: Proposal) {
      worker.current?.terminate()
      worker.current = null
      setPreview(value)
      setRunning(false)
    }
    function fallback() {
      try {
        finish(regenerate(base, options))
      } catch {
        setError('Couldn’t build a preview. Your saved plan is unchanged.')
        setRunning(false)
      }
    }
    if (typeof Worker === 'undefined') {
      fallback()
      return
    }
    try {
      worker.current = new Worker(new URL('../../app/regenerate.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker.current.onmessage = (event: MessageEvent<Proposal>) => finish(event.data)
      worker.current.onerror = (event) => {
        event.preventDefault()
        fallback()
      }
      worker.current.postMessage({ base, options })
    } catch {
      fallback()
    }
  }

  return (
    <div className="plan-builder">
      <section className="generate-card">
        <div className="generate-heading">
          <RefreshCw size={19} />
          <h3>Regenerate meal plan</h3>
        </div>
        {blocked && !preview && (
          <p className="generate-help">
            Some meals don’t fit. Try a match across the full recipe library. Your goals, fast days and food
            exclusions stay in place.
          </p>
        )}
        <fieldset disabled={running}>
          <div className="generate-modes" role="group" aria-label="What to regenerate">
            {modes.map(([value, title, description, Icon]) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => {
                  reset()
                  setScope(value)
                }}
              >
                <Icon size={19} />
                <span>
                  {title}
                  <small>{description}</small>
                </span>
              </button>
            ))}
          </div>
          {scope === 'week' && (
            <label className="generate-week">
              Week to change
              <select
                value={week}
                onChange={(e) => {
                  reset()
                  setWeek(Number(e.target.value))
                }}
              >
                {before.map((w, i) => (
                  <option key={i} value={i}>
                    {dateRange(w.plans[w.week.lead].dates)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {scope !== 'portions' && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={ratings}
                  onChange={(e) => {
                    reset()
                    setRatings(e.target.checked)
                  }}
                />
                Use diner ratings
              </label>
              <p className="rating-hint">
                {ratings
                  ? Object.keys(base.settings.library?.ratings ?? {}).length
                    ? 'Only people eating each dish count. Favorites rotate with less familiar dishes.'
                    : 'Rate dishes in Recipes to help shape future menus.'
                  : 'This preview will use variety and meal fit alone.'}
              </p>
            </>
          )}
          <label>
            <input
              type="checkbox"
              checked={seconds}
              onChange={(e) => {
                reset()
                setSeconds(e.target.checked)
              }}
            />{' '}
            Allow a second serving of Meal 1 or Snack when an adult needs it
          </label>
          {pinned && scope !== 'portions' && (
            <label>
              <input
                type="checkbox"
                checked={keep}
                onChange={(e) => {
                  reset()
                  setKeep(e.target.checked)
                }}
              />{' '}
              Keep my manual meal swaps
            </label>
          )}
          <div className="generate-actions">
            {blocked && scope === 'rotation' && (
              <button className="primary" type="button" onClick={() => run('repair')}>
                Find matching menus
              </button>
            )}
            <button
              type="button"
              className={blocked && scope === 'rotation' ? 'secondary' : 'primary'}
              onClick={() => run(scope)}
            >
              {running
                ? 'Checking menus…'
                : scope === 'portions'
                  ? 'Preview portions'
                  : scope === 'week'
                    ? 'Generate week'
                    : 'Generate rotation'}
            </button>
            {preview && (
              <button type="button" className="cancel" onClick={reset}>
                Discard preview
              </button>
            )}
          </div>
        </fieldset>
        <p className="generate-foot" ref={status} role="status">
          {running
            ? 'Checking portions, family servings and exclusions…'
            : preview
              ? (marked.length
                  ? marked.length + ' day' + (marked.length === 1 ? '' : 's') + ' with different meals. '
                  : 'Same dishes. ') + 'Review below before saving.'
              : 'Nothing changes until you save. Logged intake stays the same.'}
        </p>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
      </section>
      {preview && unresolved && (
        <p role="alert" className="notice">
          This preview still has conflicts.{' '}
          {scope === 'week'
            ? 'Check the other weeks or try a new rotation. '
            : scope === 'portions'
              ? 'Try generating a new rotation to change the dishes. '
              : ''}
          {pinned && keep
            ? 'A manual swap may be limiting your choices. Try again with swaps unlocked. '
            : ''}
          {!seconds ? 'Try allowing a second serving. ' : ''}
          {scope === 'rotation' && seconds && !(pinned && keep)
            ? 'Review the specific limits below. Sharing dinner only lets adults choose different first meals and snacks. '
            : ''}
          Your saved plan is unchanged.
        </p>
      )}
      {!running && (!standalone || preview) && (
        <Review
          settings={result.settings}
          dates={result.dates}
          standalone={standalone}
          focusWeek={standalone && scope === 'week' ? week : undefined}
          changed={marked}
          suggestions={
            preview && scope !== 'portions'
              ? { ratings, week: scope === 'week' ? week : undefined, revise }
              : undefined
          }
          previous={preview ? base.dates : undefined}
          save={() => save(result)}
          saveDraft={saveDraft ? () => saveDraft(result) : undefined}
        />
      )}
      {cancel && (
        <button type="button" className="cancel" onClick={cancel}>
          Cancel
        </button>
      )}
    </div>
  )
}
