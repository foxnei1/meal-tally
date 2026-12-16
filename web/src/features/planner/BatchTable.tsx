import { useState } from 'react'
import { useNames } from '../../app/names'
import { food, portions } from '../../app/sample'
import type { PlannedWeek } from '../../app/calendar'
import { addAmounts, exact } from '../../domain/nutrition/exact'
import type { batch } from '../../domain/nutrition/family'
import { ServingGuide } from '../household/Family'

type Batch = ReturnType<typeof batch>
export function BatchTable({
  breakfast = false,
  meal,
  data,
  day,
  recipe,
  member,
}: {
  breakfast?: boolean
  meal: Batch
  data: PlannedWeek
  day: number
  recipe: string
  member: string
}) {
  const names = useNames()
  const [selected, setSelected] = useState(member)
  const diners = Object.keys(meal.servings)
  const ids = Object.keys(meal.measured)
  const family = Object.keys(meal.family)
  const current = diners.includes(selected) ? selected : diners[0]
  const familyMember = data.week.family?.[current]
  const amount = meal.servings[current]?.quantities
  const group = family.length > 0 || Object.keys(names).length > 2
  const bags = data.prep.filter((b) => b.day === day && b.recipe === recipe && !!b.breakfast === breakfast)
  const young = family.some((id) => ['1-2', '3-5'].includes(data.week.family![id].ageBand ?? ''))
  return (
    <>
      {group && (
        <div className="batch-pick">
          <label>
            {familyMember ? 'Cooking estimate' : 'Set aside for'}
            <select aria-label="View portion" value={current} onChange={(e) => setSelected(e.target.value)}>
              {ids.length > 0 && (
                <optgroup label="Measured plates">
                  {ids.map((id) => (
                    <option value={id} key={id}>
                      {names[id]}
                    </option>
                  ))}
                </optgroup>
              )}
              {family.length > 0 && (
                <optgroup label="Family cooking estimates">
                  {family.map((id) => (
                    <option value={id} key={id}>
                      {data.week.family![id].name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          {family.length > 0 && (
            <p>Family bowl · {family.map((id) => data.week.family![id].name).join(', ')}</p>
          )}
        </div>
      )}
      {ids
        .filter((id) => meal.measured[id].count === 2)
        .map((id) => (
          <p className="extra-portions" key={id}>
            {names[id]} · 2 servings. The amounts below already include both.
          </p>
        ))}
      <table className="batch-table">
        <thead>
          <tr>
            <th scope="col">Ingredient</th>
            {group ? (
              <>
                <th scope="col">Total</th>
                {family.length > 0 && <th scope="col">Family</th>}
                <th scope="col">{familyMember ? 'Share' : 'Plate'}</th>
              </>
            ) : (
              Object.keys(names).map((id) => (
                <th scope="col" key={id}>
                  {names[id]}
                </th>
              ))
            )}
          </tr>
        </thead>
        <tbody>
          {Object.keys(meal.total).map((key) => (
            <tr key={key}>
              <th scope="row">
                {food(key).name}
                {food(key).unit === 'oz' ? ' (cooked)' : ''}
              </th>
              {group ? (
                <>
                  <td>{portions(meal.total[key], key)}</td>
                  {family.length > 0 && <td>{portions(meal.bowl[key], key)}</td>}
                  <td>{amount ? portions(amount[key], key) : '—'}</td>
                </>
              ) : (
                Object.keys(names).map((id) => (
                  <td key={id}>
                    {meal.servings[id] ? portions(meal.servings[id].quantities[key], key) : '—'}
                  </td>
                ))
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {group && (
        <div className="batch-note">
          {[...new Set(bags.map((b) => b.ingredient))].map((id) => {
            const group = bags.filter((b) => b.ingredient === id)
            return (
              <div key={id}>
                <strong>
                  Prep {portions(exact(addAmounts(group.map((b) => b.raw))), id)} raw{' '}
                  {food(id).name.toLowerCase()} · {group.length} {group.length === 1 ? 'bag' : 'bags'}
                </strong>
              </div>
            )
          })}
          {family.length > 0 && (
            <p>
              The total includes{' '}
              {ids.length === 0
                ? 'only the family bowl'
                : `${ids.length} measured ${ids.length === 1 ? 'plate' : 'plates'} and the family bowl`}
              .{' '}
              {familyMember
                ? 'The selected share is already in the bowl. Serve to appetite.'
                : 'Set aside each measured portion before serving the rest.'}
            </p>
          )}
          {young && (
            <p>
              For young children, check texture and size. Avoid whole nuts and hard chunks.{' '}
              <a
                href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html"
                target="_blank"
                rel="noreferrer"
              >
                Choking prevention
              </a>
            </p>
          )}
          {familyMember?.ageBand && (
            <details>
              <summary>Serving guide · {familyMember.name}</summary>
              <ServingGuide band={familyMember.ageBand} />
            </details>
          )}
        </div>
      )}
    </>
  )
}
