import { ArrowRight } from 'lucide-react'
import book from '../../../../reference/python/recipes.json'
import { catalog, type MealID } from '../../domain/catalog/generated'
import type { Line } from '../../domain/nutrition/types'
import { food, portions, recipe } from '../../app/sample'
import { tags } from '../../app/household'
import { baseMeal, nutrition } from '../../app/swaps'
import { Modal } from '../../components/Modal'
import { Plate } from '../planner/Meals'
import { RecipePrint } from './RecipePrint'

export function RecipeDetails({
  id,
  issues,
  close,
  plan,
}: {
  id: MealID
  issues: string[]
  close: () => void
  plan?: () => void
}) {
  const dish = recipe(id)
  const method = book.recipes[id]
  const base = baseMeal(id)
  const stats = nutrition(base)
  const lines: Record<string, Line> = dish.lines
  const ingredients = Object.keys(lines)
  const allergens = [...new Set(ingredients.flatMap((k) => food(k).tags))]
    .map((t) => tags[t])
    .filter(Boolean)
  return (
    <Modal label={dish.name} close={close}>
      <section className="detail base-recipe">
        <div className="photo">
          <Plate id={id} large />
          <span className="serves">
            Tier {dish.tier} · Recipe v{dish.version}
          </span>
        </div>
        <div className="detail-copy">
          <h2>{dish.name}</h2>
          <p className="muted">
            One base serving · {stats.energy} kcal · {stats.protein} g protein · {stats.fiber} g fiber
          </p>
          {issues.length > 0 && <p className="notice">Exclusions · {issues.join(', ')}</p>}
          {plan && (
            <button className="primary recipe-plan" onClick={plan}>
              Choose a date <ArrowRight size={18} />
            </button>
          )}
          <table>
            <thead>
              <tr>
                <th>Ingredient</th>
                <th>Base</th>
                <th>Range</th>
              </tr>
            </thead>
            <tbody>
              {ingredients.map((k) => {
                const item = food(k)
                const l = lines[k]
                return (
                  <tr key={k}>
                    <th scope="row">
                      {item.name}
                      <small>
                        {item.state} · v{item.version}
                      </small>
                    </th>
                    <td>{portions(base.quantities[k], k)}</td>
                    <td>
                      {typeof l === 'object' ? (
                        <>
                          {l.min}–{l.max} {item.unit}
                          <small>{portions(l.step, k)} steps</small>
                        </>
                      ) : (
                        'Fixed'
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="muted">
            {allergens.length ? 'Tagged ingredients · ' + allergens.join(', ') + '. ' : ''}Check product
            labels and kitchen cross-contact separately.
          </p>
          <section className="directions">
            <RecipePrint id={id} />
            <div className="kicker">Kitchen draft</div>
            <h3>How to make it</h3>
            <p>{method.tools}. Use the ingredient states listed above.</p>
            <ol>
              {method.steps.map((step) => (
                <li key={step.text}>{step.text}</li>
              ))}
            </ol>
          </section>
          <details className="recipe-sources">
            <summary>Ingredient data</summary>
            <p>{catalog.source}. Nutrients are listed per 100 g.</p>
            {ingredients.map((k) => (
              <p key={k}>
                <b>{food(k).name}</b> · FDC {food(k).fdc} · {food(k).kcal} kcal · {food(k).protein} g
                protein · {food(k).fiber} g fiber
              </p>
            ))}
          </details>
        </div>
      </section>
    </Modal>
  )
}
