import type { OpenSwap } from '../../app/swaps'
import { useNames } from '../../app/names'
import { useState } from 'react'
import { ChevronRight, Moon } from 'lucide-react'
import { dailyName, type PlannedWeek } from '../../app/calendar'
import { fmt, labels, mealOrder, localTime, recipe, type Adult } from '../../app/sample'
import { Modal } from '../../components/Modal'
import type { Serving } from '../../domain/nutrition/types'
import { Detail, Plate } from './Meals'
import { Badge } from './Summary'

type CalendarDay = { iso: string; index: number; day: number }
export function Upcoming({
  days,
  weeks,
  member,
  choose,
  swap,
}: {
  swap: OpenSwap
  days: CalendarDay[]
  weeks: PlannedWeek[]
  member: Adult
  choose: (index: number, day: number) => void
}) {
  const names = useNames()
  const [selected, setSelected] = useState<{
    index: number
    day: number
    slot: number
    serving: Serving
  } | null>(null)
  return (
    <section className="upcoming" aria-label="Upcoming meals">
      {days.map(({ iso, index, day }) => {
        const { week, plans } = weeks[index]
        const plan = plans[member]
        if (plan.status === 'infeasible') return null
        const { meals, kcal } = plan.days[day]
        return (
          <article
            className={'panel agenda-day' + (meals.length === 4 ? ' with-breakfast' : '')}
            key={iso}
            aria-label={dailyName(iso)}
          >
            <button className="agenda-date" onClick={() => choose(index, day)}>
              <time dateTime={iso}>{dailyName(iso)}</time>
              <Badge person={week.members[member]} index={day} />
              <span className="agenda-total">{fmt(kcal)} kcal</span>
              <ChevronRight size={18} />
            </button>
            {meals.length ? (
              mealOrder(meals).map(({ meal: serving, slot }) => (
                <button
                  className="agenda-meal"
                  key={slot}
                  onClick={() => setSelected({ index, day, slot, serving })}
                >
                  <Plate id={serving.recipe} />
                  <span>
                    <span className="kicker">
                      {slot === 3 ? 'Breakfast' : labels[slot]} ·{' '}
                      {localTime(plan.schedule.meal_times[day][slot])}
                      {serving.count === 2 ? ' · 2 servings' : ''}
                    </span>
                    <strong>{recipe(serving.recipe, week.editions).name}</strong>
                  </span>
                </button>
              ))
            ) : (
              <button className="agenda-fast" onClick={() => choose(index, day)}>
                <Moon size={20} />
                No meals planned for {names[member]}
                <ChevronRight size={16} />
              </button>
            )}
          </article>
        )
      })}
      {selected && (
        <Modal
          label={recipe(selected.serving.recipe, weeks[selected.index].week.editions).name}
          close={() => setSelected(null)}
        >
          <Detail
            data={weeks[selected.index]}
            member={member}
            day={selected.day}
            slot={selected.slot}
            swap={selected.slot === 3 ? undefined : () => swap(selected.index, selected.day, selected.slot)}
            serving={selected.serving}
            directions
          />
        </Modal>
      )}
    </section>
  )
}
