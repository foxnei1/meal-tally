import { createPortal } from 'react-dom'
import { Print } from '../kitchen/Actions'
import { methodFor } from '../../domain/catalog/library'
import { useCookbook } from './Ratings'
import { useNames } from '../../app/names'
import { RecipeMethod } from './RecipeMethod'
import { YoungDinerNote } from '../household/YoungDinerNote'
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
  const columns = diners.length > 1 && diners.length <= 4
  return (
    <>
      <Print label="Print recipe" className="recipe-print-button" />
      {createPortal(
        <article className="recipe-paper">
          <small>
            MEAL TALLY · {editions[id] ? 'HOUSEHOLD' : 'KITCHEN DRAFT'} · RECIPE V
            {recipe(id, editions).version}
          </small>
          <h1>{recipe(id, editions).name}</h1>
          <p>
            {scheduled
              ? scheduled.date +
                ' · ' +
                diners.length +
                ' ' +
                (diners.length === 1 ? 'person' : 'people')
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
                {columns &&
                  diners.map(([who, plate]) => (
                    <th key={who} scope="col">
                      {names[who] ?? scheduled?.family[who].name}
                      {plate.count === 2 && ' (two servings)'}
                      {scheduled?.family[who] && ' (estimate)'}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {ingredients.map((k) => (
                <tr key={k}>
                  <td>{food(k).name}</td>
                  <td>{food(k).state}</td>
                  <td>{portions(quantities[k], k)}</td>
                  {columns &&
                    diners.map(([who, plate]) => <td key={who}>{portions(plate.quantities[k], k)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {scheduled && diners.length > 1 && !columns && (
            <>
              <h2>Measure each portion</h2>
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
          {scheduled && (
            <YoungDinerNote bands={Object.keys(scheduled.meal.family).map((id) => scheduled.family[id].ageBand)} />
          )}
          <h2>How to make it</h2>
          <RecipeMethod method={method} ingredients={ingredients} shared={diners.length > 1} />
        </article>,
        document.body,
      )}
    </>
  )
}
