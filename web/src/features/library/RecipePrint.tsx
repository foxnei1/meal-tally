import { createPortal } from 'react-dom'
import { Printer } from 'lucide-react'
import { methodFor } from '../../domain/catalog/library'
import { useCookbook } from './Ratings'
import { useNames } from '../../app/names'
import { food, portions, recipe } from '../../app/sample'
import { baseMeal, nutrition } from '../../app/swaps'
import { type batch } from '../../domain/nutrition/family'
import type { Week } from '../../domain/nutrition/types'

type Schedule = { meal: ReturnType<typeof batch>; date: string; family: NonNullable<Week['family']> }
export function RecipePrint({ id, scheduled }: { id: string; scheduled?: Schedule }) {
  const names = useNames()
  const {
    library: { editions },
  } = useCookbook()
  const method = methodFor(id, editions)
  const serving = baseMeal(id, editions)
  const stats = nutrition(serving)
  const quantities = scheduled?.meal.total ?? serving.quantities
  const ingredients = Object.keys(quantities)
  const diners = Object.entries(scheduled?.meal.servings ?? {})
  return (
    <>
      <button className="recipe-print-button" onClick={() => window.print()}>
        <Printer size={16} />
        Print recipe
      </button>
      {createPortal(
        <article className="recipe-paper">
          <small>
            MEAL TALLY · {editions[id] ? 'HOUSEHOLD' : 'KITCHEN DRAFT'} · RECIPE V
            {recipe(id, editions).version}
          </small>
          <h1>{recipe(id, editions).name}</h1>
          <p>
            {scheduled
              ? scheduled.date + ' · ' + diners.length + ' ' + (diners.length === 1 ? 'person' : 'people')
              : 'One base serving · ' +
                stats.energy +
                ' kcal · ' +
                stats.protein +
                ' g protein · ' +
                stats.fiber +
                ' g fiber'}
          </p>
          <table>
            <thead>
              <tr>
                <th>Ingredient</th>
                <th>State</th>
                <th>{scheduled ? 'Batch total' : 'Base amount'}</th>
              </tr>
            </thead>
            <tbody>
              {ingredients.map((k) => (
                <tr key={k}>
                  <td>{food(k).name}</td>
                  <td>{food(k).state}</td>
                  <td>{portions(quantities[k], k)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>How to make it</h2>
          <p>{method.tools}. Use ingredients in the states listed above.</p>
          <ol>
            {method.steps.map((s, i) => (
              <li key={i}>{s.text}</li>
            ))}
          </ol>
          {scheduled && diners.length > 1 && (
            <>
              <h2>Divide the batch</h2>
              <p>Set aside the measured plates first. Family amounts are cooking estimates.</p>
              {diners.map(([who, plate]) => (
                <div key={who}>
                  <b>
                    {names[who] ?? scheduled.family[who].name}
                    {plate.count === 2 ? ' · 2 servings combined' : ''}
                    {scheduled.family[who] ? ' · Family estimate' : ''}
                  </b>
                  <p>
                    {ingredients
                      .map((k) => food(k).name + ' ' + portions(plate.quantities[k], k))
                      .join(' · ')}
                  </p>
                </div>
              ))}
            </>
          )}
        </article>,
        document.body,
      )}
    </>
  )
}
