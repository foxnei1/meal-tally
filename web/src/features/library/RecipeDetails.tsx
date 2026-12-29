import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { download } from '../backups/BackupView'
import { copyForm, methodFor } from '../../domain/catalog/library'
import { Ratings, useCookbook } from './Ratings'
import { catalog } from '../../domain/catalog/generated'
import type { Line } from '../../domain/nutrition/types'
import { food, portions, recipe } from '../../app/sample'
import { tags } from '../../app/household'
import { baseMeal, nutrition } from '../../app/swaps'
import { Modal } from '../../components/Modal'
import { Plate } from '../planner/Meals'
import { RecipePrint } from './RecipePrint'
import { RecipeMethod } from './RecipeMethod'

export function RecipeDetails({
  id,
  issues,
  close,
  plan,
  edit,
}: {
  id: string
  issues: string[]
  close: () => void
  edit?: () => void
  plan?: () => void
}) {
  const {
    library: { editions },
  } = useCookbook()
  const dish = recipe(id, editions)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  async function exportRecipe() {
    setMessage('')
    setSaving(true)
    try {
      const ok = await download(
        JSON.stringify(copyForm(id, editions), null, 2),
        'meal-tally-recipe-v' + dish.version + '.json',
      )
      setMessage(ok ? 'Recipe export started.' : 'Recipe download cancelled. You can try again.')
    } catch {
      setMessage('Couldn’t save the recipe. Check storage or choose a different location and try again.')
    } finally {
      setSaving(false)
    }
  }
  const method = methodFor(id, editions)
  const base = baseMeal(id, editions)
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
          <div className="recipe-actions">
            {plan && (
              <button className="primary recipe-plan" onClick={plan}>
                Choose a date <ArrowRight size={18} />
              </button>
            )}
            {edit && (
              <button className="k-button" onClick={edit}>
                {editions[id] ? 'Edit recipe' : 'Make a copy'}
              </button>
            )}
          </div>
          <Ratings dish={id} />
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
                          {portions(l.min, k)}–{portions(l.max, k)}
                          <small>{portions(l.step, k)} steps</small>
                        </>
                      ) : dish.smallerPortion?.food === k ? (
                        <>
                          {portions(dish.smallerPortion.amount, k)}
                          <small>Only if the snack limit rules out the usual portion</small>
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
            <div className="kicker">{editions[id] ? 'Household recipe' : 'Kitchen draft'}</div>
            <h3>How to make it</h3>
            <RecipeMethod method={method} ingredients={ingredients} />
          </section>
          {edit && (
            <button className="k-button" disabled={saving} onClick={() => void exportRecipe()}>
              Download recipe
            </button>
          )}
          {message && <p className="notice" role="status">{message}</p>}
          <details className="recipe-sources">
            <summary>Ingredient data</summary>
            {editions[id]?.source && <p>{editions[id].source}</p>}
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
