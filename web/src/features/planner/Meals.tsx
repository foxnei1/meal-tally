import { useNames } from '../../app/names'
import { useState } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock3,
  Moon,
  UsersRound,
} from 'lucide-react'
import { methodFor, catalogFor } from '../../domain/catalog/library'
import { Ratings } from '../library/Ratings'
import {
  food,
  hours,
  labels,
  mealOrder,
  localTime,
  mealCalories,
  recipe,
  type Adult,
} from '../../app/sample'
import { Modal } from '../../components/Modal'
import type { Serving } from '../../domain/nutrition/types'
import { RecipePrint } from '../library/RecipePrint'
import { BatchTable } from './BatchTable'
import type { PlannedWeek } from '../../app/calendar'

import { batch } from '../../domain/nutrition/family'

export function Plate({ id, large = false }: { id: string; large?: boolean }) {
  if (id.startsWith('dish-')) return <img src="/household-dish.svg" loading="lazy" alt="" />
  return <img src={`/cove/${large ? '' : 'thumb/'}${id}.webp`} loading="lazy" alt="" />
}

function UpcomingButton({ open }: { open: () => void }) {
  return (
    <button className="upcoming-link" onClick={open}>
      <CalendarDays size={19} /> Next 14 days <ArrowRight size={18} />
    </button>
  )
}

type PortionsProps = {
  serving: Pick<Serving, 'recipe'>
  data: PlannedWeek
  member: Adult
  day: number
  slot: number
}
export function Detail({
  serving,
  data,
  member,
  day,
  slot,
  directions,
  open,
  swap,
}: { directions: boolean; open?: () => void; swap?: () => void } & PortionsProps) {
  const key = serving.recipe
  const dish = recipe(key, data.week.editions)
  const method = methodFor(key, data.week.editions)
  const meal = batch(catalogFor(data.week.editions), data.week, data.plans, day, slot, key)
  const lines = Object.keys(dish.lines)
  const count = Object.keys(meal.servings).length
  const note = lines.some((id) => food(id).unit === 'oz') ? 'Meat and seafood weights are cooked.' : ''
  return (
    <section className="detail" aria-label={dish.name + ' portions'}>
      <div className="photo">
        <Plate id={key} large />
        <span className="serves">
          <UsersRound size={16} />
          {count === 1 ? 'Solo meal' : count === 2 ? 'For two' : 'For ' + count}
        </span>
      </div>
      <div className="detail-copy">
        <div className="detail-head">
          <h2>{dish.name}</h2>
          {!directions && (
            <button onClick={open} className="recipe-button">
              <BookOpen size={17} />
              Recipe
            </button>
          )}
        </div>
        {slot === 3 && <p className="muted">Refeed breakfast · Change this meal in Schedule.</p>}
        {swap && (
          <button className="swap-link" onClick={swap}>
            <ArrowLeftRight size={16} />
            Swap meal
          </button>
        )}
        <BatchTable
          breakfast={slot === 3}
          key={key}
          meal={meal}
          data={data}
          day={day}
          recipe={key}
          member={member}
        />
        {directions && <Ratings dish={key} />}
        {directions && (
          <section className="directions">
            <RecipePrint
              id={key}
              scheduled={{
                meal,
                date: data.plans[data.week.lead].dates[day],
                family: data.week.family ?? {},
              }}
            />
            <div className="kicker">
              {data.week.editions?.[key] ? 'Household recipe · v' + dish.version : 'Kitchen draft'}
            </div>
            <h3>How to make it</h3>
            <p>
              {method.tools}. {note} {count > 1 ? 'Set aside any measured portions before serving.' : ''}
            </p>
            <ol>
              {method.steps.map((step, index) => (
                <li key={index}>{step.text}</li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </section>
  )
}

type Props = {
  data: PlannedWeek
  member: Adult
  day: number
  changeAdult: (id: Adult) => void
  edit: () => void
  upcoming: () => void
  isToday: boolean
  swap: (slot: number, source?: string) => void
  initialSlot?: number
}
export function Meals({
  data,
  member,
  day,
  changeAdult,
  edit,
  upcoming,
  isToday,
  swap,
  initialSlot,
}: Props) {
  const [selectedSlot, setSlot] = useState(initialSlot ?? 2)
  const [modal, setModal] = useState<'portions' | 'recipe' | null>(null)
  const plan = data.plans[member]
  if (plan.status === 'infeasible') return null
  const { meals } = plan.days[day]
  const family = <FamilyMeals swap={swap} day={day} data={data} member={member} />
  if (!meals.length)
    return (
      <>
        <FastDay
          data={data}
          day={day}
          member={member}
          changeAdult={changeAdult}
          swap={swap}
          edit={edit}
          upcoming={upcoming}
        />
        {family}
      </>
    )
  const slot = meals[selectedSlot] ? selectedSlot : 2
  const energy = mealCalories(plan.days[day])
  const detail = {
    serving: meals[slot],
    day,
    slot,
    data,
    member,
    swap: slot === 3 ? undefined : () => swap(slot),
  }
  const open = () => setModal('recipe')
  return (
    <div className="today-grid">
      <section className="meal-list" aria-label="Meals">
        <div className="section-heading">
          <h1>{isToday ? 'Today’s meals' : 'Daily meals'}</h1>
          <button className="timing" onClick={edit}>
            <Clock3 size={15} />
            {hours(plan, day)}
          </button>
        </div>
        {mealOrder(meals).map(({ meal: m, slot: i }) => (
          <button
            key={i}
            className="meal"
            data-slot={i}
            aria-pressed={slot === i}
            onClick={() => {
              setSlot(i)
              if (window.matchMedia('(max-width: 800px)').matches) setModal('portions')
            }}
          >
            <Plate id={m.recipe} />
            <span className="meal-name">
              <span className="kicker">
                {i === 3 ? 'Breakfast' : labels[i]} · {localTime(plan.schedule.meal_times[day][i])}
                {m.count === 2 ? ' · 2 servings' : ''}
              </span>
              <strong>{recipe(m.recipe, data.week.editions).name}</strong>
            </span>
            <span className="meal-kcal">
              <b>{energy[i]}</b>kcal
            </span>
            <ChevronRight className="row-arrow" size={19} />
          </button>
        ))}
        {plan.status === 'approximate' && (
          <p role="status">Accepted with shortfalls. See Week for the daily differences.</p>
        )}
        {family}
        <UpcomingButton open={upcoming} />
      </section>
      <div className="desktop-detail">
        <Detail {...detail} directions={false} open={open} />
      </div>
      {modal && (
        <Modal close={() => setModal(null)} label={recipe(meals[slot].recipe, data.week.editions).name}>
          <Detail {...detail} directions={modal === 'recipe'} open={open} />
        </Modal>
      )}
    </div>
  )
}

function FamilyMeals({ day, data, member, swap }: Pick<Props, 'day' | 'data' | 'member' | 'swap'>) {
  const [chosen, setChosen] = useState<number | null>(null)
  const diners = Object.values(data.week.family ?? {})
  if (!diners.length) return null
  const menu = data.week.menu[day]
  return (
    <section className="panel family-meals">
      <h2>Family meals</h2>
      {menu.map((key, slot) => {
        const included = diners.filter((d) => d.slots.includes(slot))
        if (!included.length) return null
        const count = Object.keys(
          batch(catalogFor(data.week.editions), data.week, data.plans, day, slot, key).servings,
        ).length
        return (
          <button key={slot} onClick={() => setChosen(slot)}>
            <Plate id={key} />
            <span>
              <span className="kicker">
                {labels[slot]} · {count} {count === 1 ? 'person' : 'people'}
              </span>
              <strong>{recipe(key, data.week.editions).name}</strong>
            </span>
            <ChevronRight size={18} />
          </button>
        )
      })}
      {chosen !== null && (
        <Modal close={() => setChosen(null)} label={recipe(menu[chosen], data.week.editions).name}>
          <Detail
            day={day}
            data={data}
            member={member}
            serving={{ recipe: menu[chosen] }}
            slot={chosen}
            swap={() => swap(chosen, 'household')}
            directions
          />
        </Modal>
      )}
    </section>
  )
}

function FastDay({ data, day, member, changeAdult, edit, upcoming, swap }: Omit<Props, 'isToday'>) {
  const names = useNames()
  const other = Object.keys(data.plans).find((id) => {
    const p = data.plans[id]
    return p.status !== 'infeasible' && p.days[day].meals.length > 0
  })
  const p = other && data.plans[other]
  const dinner = p && p.status !== 'infeasible' && p.days[day].meals[2]
  return (
    <section className="panel fast">
      <Moon size={34} />
      <h1>No meals planned for {names[member]}</h1>
      <p>
        {dinner && other
          ? `${names[other]} has ${recipe(dinner.recipe, data.week.editions).name} for dinner.`
          : 'No measured plates are scheduled for this date.'}
      </p>
      <button className="primary" onClick={other ? () => changeAdult(other) : edit}>
        {other ? `See ${names[other]}’s meals` : 'Edit schedule'}
        <ArrowRight size={19} />
      </button>
      <button className="swap-link" onClick={() => swap(2, 'household')}>
        <ArrowLeftRight size={16} />
        Swap household dinner
      </button>
      <UpcomingButton open={upcoming} />
    </section>
  )
}
