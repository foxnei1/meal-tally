import { food } from '../../app/sample'
import type { methodFor } from '../../domain/catalog/library'
import book from '../../../../reference/python/recipes.json'

const { prep } = book
const chart = 'https://www.foodsafety.gov/food-safety-charts/safe-minimum-internal-temperatures'
const eggs = 'https://www.fda.gov/food/buy-store-serve-safe-food/what-you-need-know-about-egg-safety'
const handling = 'https://www.fda.gov/food/buy-store-serve-safe-food/safe-food-handling'

export function RecipeMethod({
  method,
  ingredients,
  shared = false,
}: {
  method: ReturnType<typeof methodFor>
  ingredients: string[]
  shared?: boolean
}) {
  const egg = ingredients.includes('egg')
  const components = Object.entries(prep.components).filter(([key]) => ingredients.includes(key))
  const fromRaw = ingredients.some((key) => 'yield' in food(key))
  const builtIn = 'mealVersion' in method
  return (
    <>
      <p className="muted">
        {method.tools}. {builtIn && prep.kit}
      </p>
      {shared && (
        <p className="portion-reminder">
          <strong>Measure before mixing.</strong> Set out one bowl per diner. {prep.shared}
        </p>
      )}
      {components.length > 0 && (
        <section className="component-prep" aria-label="Ingredient preparation">
          <p>
            <strong>Before you start</strong> · {prep.cooked} {prep.storage}
          </p>
          {fromRaw && <p>{prep.handling}</p>}
          {components.map(([key, directions]) => (
            <p key={key}>
              <strong>{food(key).name} · cooked weight</strong> · {directions}
            </p>
          ))}
        </section>
      )}
      {egg && <p className="muted">{prep.egg}</p>}
      {ingredients.includes('pita') && <p className="muted">{prep.pita}</p>}
      {ingredients.some((key) => prep.spiceKeys.includes(key)) && (
        <p className="muted">{prep.spices}</p>
      )}
      <ol>
        {method.steps.map((step, index) => (
          <li key={index}>{step.text}</li>
        ))}
      </ol>
      {builtIn && <p className="muted">{prep.seasoning}</p>}
      <p className="muted recipe-guidance">
        {(ingredients.includes('salmon') || ingredients.includes('shrimp')) && (
          <>
            <a href={prep.fishCode} target="_blank" rel="noreferrer">
              FDA Food Code §3-501.13(E)
            </a>{' '}
            ·{' '}
          </>
        )}
        {egg && (
          <>
            <a href={eggs} target="_blank" rel="noreferrer">
              FDA egg guidance
            </a>{' '}
            ·{' '}
          </>
        )}
        {(egg || components.length > 0) && (
          <>
            <a href={chart} target="_blank" rel="noreferrer">
              FoodSafety.gov temperature chart
            </a>{' '}
            ·{' '}
          </>
        )}
        <a href={handling} target="_blank" rel="noreferrer">
          FDA safe food handling
        </a>
      </p>
    </>
  )
}
