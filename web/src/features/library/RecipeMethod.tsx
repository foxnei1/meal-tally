import { food } from '../../app/sample'
import type { methodFor } from '../../domain/catalog/library'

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
  const cooked = ingredients.map(food).filter((item) => item.state === 'cooked')
  return (
    <>
      <p className="muted">{method.tools}.</p>
      {shared && (
        <p className="portion-reminder">
          <strong>Measure before mixing.</strong> Set out one bowl per diner. Keep unequal portions
          separate, including any oil or dressing.
        </p>
      )}
      {cooked.length > 0 && (
        <p className="muted">
          Weigh {new Intl.ListFormat('en').format(cooked.map((item) => item.name.toLowerCase()))} after
          cooking. For warm dishes, start with freshly cooked food or reheat leftovers to 165°F (74°C).
        </p>
      )}
      {egg && (
        <p className="muted">
          Cook whole eggs until the whites and yolks are firm. Check mixed egg dishes with a food
          thermometer for 160°F (71°C). Casseroles and reheated leftovers need 165°F (74°C).
        </p>
      )}
      <ol>
        {method.steps.map((step, index) => (
          <li key={index}>{step.text}</li>
        ))}
      </ol>
      <p className="muted recipe-guidance">
        {egg && (
          <>
            <a href={eggs} target="_blank" rel="noreferrer">
              FDA egg guidance
            </a>{' '}
            ·{' '}
          </>
        )}
        {(egg || cooked.length > 0) && (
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
