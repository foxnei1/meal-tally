import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { dailyName, type PlannedWeek, type Settings } from '../../app/calendar'
import {
  match,
  isFavorite,
  mealReason,
  matchLabel,
  mealsOn,
  remember,
  type History,
} from '../../app/preferences'
import { labels, recipe, weekdays } from '../../app/sample'
import type { Selection } from '../../app/swaps'
import { rootOf } from '../../domain/catalog/library'
import { useSuggestions } from '../library/useSuggestions'
import { Plate } from '../planner/Meals'
import './recommendations.css'

export type SuggestionOptions = {
  ratings: boolean
  week?: number
  revise: (selection: Selection, key: string) => void
}
type Props = { data: PlannedWeek; settings: Settings; options: SuggestionOptions }

function Alternatives({
  data,
  settings,
  options,
  selection,
  close,
}: Props & { selection: Selection; close: () => void }) {
  const { top, pending, checks } = useSuggestions(data, selection, settings, true, options.ratings)
  return (
    <div className="meal-alternatives">
      <p role="status">
        {pending
          ? 'Checking this week’s portions…'
          : top.length
            ? 'Choose a swap for this date. Review the updated week before saving.'
            : 'No suggested swaps for this meal. Other recipes may need a new menu or a review of the week.'}
      </p>
      {top.map(({ key, match }) => {
        const name = recipe(key, data.week.editions).name
        return (
          <button
            key={key}
            type="button"
            aria-label={'Use ' + name + ' in preview'}
            onClick={() => {
              options.revise(selection, key)
              close()
            }}
          >
            <Plate id={key} />
            <span>
              <b>{name}</b>
              <small>
                {checks[key] === 'Check warnings' && 'Check warnings · '}
                {matchLabel(match, options.ratings)}
              </small>
            </span>
            <span>Use</span>
          </button>
        )
      })}
    </div>
  )
}

export function MenuReasons({
  data,
  settings,
  index,
  options,
  expanded,
}: Props & { index: number; expanded: boolean }) {
  const { ratings } = options
  const dates = data.plans[data.week.lead].dates
  const people = { ...settings.home.profiles, ...settings.home.family }
  const history: History = new Map()
  const favorites = new Set<string>()
  const days = dates.map((iso, d) =>
    mealsOn(data, d).map((meal) => {
      const why = match(settings.library, meal, history, ratings)
      if (isFavorite(why)) favorites.add(rootOf(meal.key))
      remember(history, meal)
      const fixed = settings.swaps?.some(
        (s) => s.day === iso && s.source === meal.source && s.slot === meal.slot,
      )
      return { ...meal, why, fixed }
    }),
  )
  const [day, select] = useState(() =>
    Math.max(
      0,
      days.findIndex((list) => list.length),
    ),
  )
  const [active, show] = useState<string>()
  const close = () => show(undefined)
  return (
    <details className="menu-reasons" open={expanded || undefined}>
      <summary>
        Why these meals?
        <span>
          {history.size} different dishes
          {favorites.size
            ? ' · ' + favorites.size + (favorites.size === 1 ? ' favorite' : ' favorites')
            : ''}
        </span>
      </summary>
      <p>
        {ratings
          ? 'Only diners at each meal count. A low rating makes a dish less likely.'
          : 'Ratings are off for this preview.'}{' '}
        The planner favors variety and checks portions and exclusions first.
      </p>
      <div className="reason-days" role="group" aria-label="View meal suggestions by day">
        {dates.map((iso, d) => (
          <button
            key={iso}
            type="button"
            onClick={() => {
              select(d)
              close()
            }}
            aria-pressed={d === day}
            aria-label={dailyName(iso)}
          >
            {weekdays[d].slice(0, 3)}
            <b>{Number(iso.slice(-2))}</b>
          </button>
        ))}
      </div>
      {!days[day].length && <p>No meals scheduled for this day.</p>}
      {days[day].map(({ source, slot, key, people: ids, why, fixed }) => {
        const title = recipe(key, data.week.editions).name
        const row = source + '-' + slot
        const open = active === row
        const votes = ids.map((id) => {
          const vote = why.votes.find((v) => v.id === id)
          return people[id].name + (vote ? ' ' + vote.stars + '★' : '')
        })
        const reason = slot === 3 ? 'Scheduled breakfast' : fixed ? 'Manual swap' : mealReason(why, ratings)
        return (
          <div key={row} className="reason-row">
            <div className="reason-meal">
              <Plate id={key} />
              <div>
                <small>
                  {labels[slot] ?? 'Breakfast'} · {reason}
                </small>
                <strong>{title}</strong>
                <p>{votes.join(' · ')}</p>
              </div>
              {slot !== 3 && (
                <button
                  type="button"
                  aria-label={
                    (open ? 'Hide' : 'See') +
                    ' swaps for ' +
                    title +
                    ' for ' +
                    ids.map((id) => people[id].name).join(', ')
                  }
                  aria-expanded={open}
                  onClick={() => show(open ? undefined : row)}
                >
                  <ArrowLeftRight size={14} />
                  {open ? 'Hide' : 'Swaps'}
                </button>
              )}
            </div>
            {open && (
              <Alternatives
                data={data}
                settings={settings}
                options={options}
                selection={{ day, slot, source, index }}
                close={close}
              />
            )}
          </div>
        )
      })}
    </details>
  )
}
