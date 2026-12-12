import { useState } from 'react'
import { ArrowRight, BookOpen, CalendarDays, ChevronRight, Clock3, Moon, UsersRound } from 'lucide-react'
import book from '../../../../reference/python/recipes.json'
import {
  adults,
  food,
  hours,
  labels,
  localTime,
  mealCalories,
  partner,
  portions,
  recipe,
  type Adult,
} from '../../app/sample'
import { Modal } from '../../components/Modal'
import type { Household, Plan, Serving } from '../../domain/nutrition/types'

export function Plate({ id, large = false }: { id: string; large?: boolean }) {
  return <img src={`/cove/${large ? '' : 'thumb/'}${id}.webp`} loading="lazy" alt="" />
}

function UpcomingButton({ open }: { open: () => void }) {
  return (
    <button className="upcoming-link" onClick={open}>
      <CalendarDays size={19} /> Next 14 days <ArrowRight size={18} />
    </button>
  )
}

type PortionsProps = { serving: Serving; plans: Household['plans']; day: number; slot: number }
export function Detail({
  serving,
  plans,
  day,
  slot,
  directions,
  open,
}: { directions: boolean; open?: () => void } & PortionsProps) {
  const key = serving.recipe
  const dish = recipe(key)
  const method = book.recipes[key as keyof typeof book.recipes]
  const servings = adults.map((id) => {
    const p = plans[id]
    const m = p.status !== 'infeasible' && p.days[day].meals[slot]
    return m && m.recipe === key ? m.quantities : null
  })
  const lines = Object.keys(dish.lines)
  const count = servings.filter(Boolean).length
  const note = lines.some((id) => food(id).unit === 'oz') ? 'Meat and seafood weights are cooked.' : ''
  return (
    <section className="detail" aria-label={dish.name + ' portions'}>
      <div className="photo">
        <Plate id={key} large />
        <span className="serves">
          <UsersRound size={16} />
          {count === 2 ? 'For two' : 'Solo meal'}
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
        <table>
          <thead>
            <tr>
              <th scope="col">Ingredient</th>
              {adults.map((id) => (
                <th scope="col" key={id}>
                  Adult {id}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((id) => (
              <tr key={id}>
                <th scope="row">
                  {food(id).name}
                  {food(id).unit === 'oz' ? ' (cooked)' : ''}
                </th>
                {servings.map((s, i) => (
                  <td key={adults[i]}>{s ? portions(s[id], id) : '—'}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {directions && (
          <section className="directions">
            <div className="kicker">Kitchen draft</div>
            <h3>How to make it</h3>
            <p>
              {method.tools}. {note} {count === 2 ? 'Measure each plate separately.' : ''}
            </p>
            <ol>
              {method.steps.map((step) => (
                <li key={step.text}>{step.text}</li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </section>
  )
}

type Props = {
  plans: Household['plans']
  member: Adult
  day: number
  changeAdult: (id: Adult) => void
  edit: () => void
  upcoming: () => void
  isToday: boolean
}
export function Meals({ plans, member, day, changeAdult, edit, upcoming, isToday }: Props) {
  const [slot, setSlot] = useState(2)
  const [modal, setModal] = useState<'portions' | 'recipe' | null>(null)
  const plan = plans[member]
  if (plan.status === 'infeasible') return null
  const { meals } = plan.days[day]
  if (!meals.length)
    return (
      <FastDay
        partnerPlan={plans[partner(member)]}
        member={member}
        day={day}
        changeAdult={changeAdult}
        edit={edit}
        upcoming={upcoming}
      />
    )
  const energy = mealCalories(plan.days[day])
  const detail = { serving: meals[slot], day, slot, plans }
  const open = () => setModal('recipe')
  return (
    <div className="today-grid">
      <section className="meal-list" aria-label="Meals">
        <div className="section-heading">
          <h1>{isToday ? 'Today’s meals' : 'Daily meals'}</h1>
          <button className="timing" onClick={edit}>
            <Clock3 size={15} />
            {hours(plan)}
          </button>
        </div>
        {meals.map((m, i) => (
          <button
            key={m.recipe}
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
                {labels[i]} · {localTime(plan.schedule.meal_times[day][i])}
              </span>
              <strong>{recipe(m.recipe).name}</strong>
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
        <UpcomingButton open={upcoming} />
      </section>
      <div className="desktop-detail">
        <Detail {...detail} directions={false} open={open} />
      </div>
      {modal && (
        <Modal close={() => setModal(null)} label={recipe(meals[slot].recipe).name}>
          <Detail {...detail} directions={modal === 'recipe'} open={open} />
        </Modal>
      )}
    </div>
  )
}

function FastDay({
  partnerPlan,
  day,
  member,
  changeAdult,
  edit,
  upcoming,
}: Omit<Props, 'plans' | 'isToday'> & { partnerPlan: Plan }) {
  const other = partner(member)
  const dinner = partnerPlan.status !== 'infeasible' && partnerPlan.days[day].meals[2]
  return (
    <section className="panel fast">
      <Moon size={34} />
      <h1>No meals planned for Adult {member}</h1>
      <p>
        {dinner
          ? `Adult ${other} has ${recipe(dinner.recipe).name} for dinner.`
          : 'Both adults have a full fast on this date.'}
      </p>
      <button className="primary" onClick={dinner ? () => changeAdult(other) : edit}>
        {dinner ? `See Adult ${other}’s meals` : 'Edit schedule'}
        <ArrowRight size={19} />
      </button>
      <UpcomingButton open={upcoming} />
    </section>
  )
}
