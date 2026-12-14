import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, FileUp, Plus, Trash2 } from 'lucide-react'
import { catalog } from '../../domain/catalog/generated'
import { example, importRecipe } from '../../domain/catalog/import'
import {
  blankForm,
  compile,
  emptyItem,
  ingredient,
  issue,
  latest,
  numberOf,
  saveRecipe,
  unitsFor,
  type Item,
  type RecipeForm,
} from '../../domain/catalog/library'
import { newId, tags } from '../../app/household'
import { labels, portions } from '../../app/sample'
import { baseMeal, nutrition, conflicts } from '../../app/swaps'
import { storageMessage } from '../../data/localStorageRepository'
import { useCookbook } from './Ratings'

export type EditorStart = { root?: string; form?: RecipeForm; importing?: boolean }
const foods = Object.entries(catalog.ingredients).sort((a, b) => a[1].name.localeCompare(b[1].name))
export const tiers = { A: 'Meal 1 · Everyday', B: 'Meal 1 · Hearty', C: 'Snack', D: 'Dinner' }
function IngredientRow({
  item,
  index,
  change,
  remove,
}: {
  item: Item
  index: number
  change: (item: Item) => void
  remove: () => void
}) {
  const f = ingredient(item.food)
  const edit = (fields: Partial<Item>) => change({ ...item, ...fields })
  const options = f ? unitsFor(f.unit) : []
  function amount(field: 'amount' | 'min' | 'max' | 'step', title: string) {
    return (
      <label>
        {title}
        <input
          maxLength={24}
          aria-label={title + ' ' + index}
          placeholder={field === 'amount' ? 'e.g. 150' : ''}
          value={item[field]}
          onChange={(e) => edit({ [field]: e.target.value })}
        />
      </label>
    )
  }
  return (
    <fieldset className="ingredient-line">
      <legend>Ingredient {index}</legend>
      {item.original && <p className="original-line">Imported · {item.original}</p>}
      <div className="ingredient-controls">
        <label>
          Ingredient
          <select
            value={item.food}
            aria-label={'Ingredient ' + index}
            onChange={(e) => {
              const food = e.target.value,
                next = ingredient(food)
              const compatible = next && unitsFor(next.unit).includes(item.unit)
              const unit = compatible ? item.unit : item.original ? '' : (next?.unit ?? '')
              edit({
                food,
                unit,
                ...(!compatible && item.unit ? { amount: '', min: '', max: '', step: '' } : {}),
              })
            }}
          >
            <option value="">Choose a food</option>
            {foods.map(([id, f]) => (
              <option key={id} value={id}>
                {f.name} · {f.state}
              </option>
            ))}
          </select>
        </label>
        {amount('amount', 'Amount')}
        <label>
          Unit
          <select
            aria-label={'Unit ' + index}
            disabled={!f}
            value={item.unit}
            onChange={(e) => edit({ unit: e.target.value })}
          >
            {!options.includes(item.unit) && <option value={item.unit}>Check unit</option>}
            {options.map((unit) => (
              <option key={unit}>{unit}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          aria-label={'Remove ingredient ' + index}
          className="remove-line"
          onClick={remove}
        >
          <Trash2 size={17} />
        </button>
      </div>
      {f && !options.includes(item.unit) && (
        <p className="match-needed">
          Check the imported quantity. Enter the amount in {f.unit} or a compatible unit.
        </p>
      )}
      {f ? (
        <div className="range-options">
          <label>
            Portion
            <select
              aria-label={'Portion ' + index}
              value={item.role}
              onChange={(e) => edit({ role: e.target.value as Item['role'] })}
            >
              <option value="fixed">Fixed</option>
              <option value="protein_lever">Adjust protein</option>
              <option value="carb_lever">Adjust carbs</option>
              <option value="fat_lever">Adjust fat</option>
            </select>
          </label>
          {item.role !== 'fixed' ? (
            <>
              {amount('min', 'Minimum')}
              {amount('max', 'Maximum')}
              {amount('step', 'Step')}
            </>
          ) : (
            <small>
              Weigh {f.state}
              {'yield' in f ? ' · ' + Math.round(Number(f.yield) * 100) + '% cooked yield' : ''}
              {f.tags.length ? ' · ' + f.tags.map((k) => tags[k]).join(', ') : ''}
            </small>
          )}
        </div>
      ) : (
        item.original && (
          <p className="match-needed">
            Match this line to a food and verify its quantity. Leave it in draft if the ingredient is
            unavailable.
          </p>
        )
      )}
    </fieldset>
  )
}
function ReviewRecipe({ form, version }: { form: RecipeForm; version: number }) {
  const { home } = useCookbook()
  const dish = compile(form)
  const editions = { ['preview-v' + version]: form }
  const key = 'preview-v' + version
  const serving = baseMeal(key, editions)
  const n = nutrition(serving)
  const diners = [
    ...Object.keys(home.profiles),
    ...Object.keys(home.family).filter((id) => home.family[id].slots.includes(dish.slot)),
  ]
  const blocked = conflicts(home, diners, key, editions)
  const allergens = [...new Set(Object.keys(dish.lines).flatMap((k) => ingredient(k)!.tags))].map(
    (k) => tags[k],
  )
  return (
    <div className="review-recipe">
      <div className="kicker">
        {labels[dish.slot]} · Version {version} · Original yield {form.serves}
      </div>
      <h2>{form.name}</h2>
      <p className="muted">{form.source}</p>
      <h3>One base serving</h3>
      <div className="recipe-nutrients">
        <b>{n.energy} kcal</b>
        <b>{n.protein} g protein</b>
        <b>{n.fiber} g fiber</b>
      </div>
      {Object.entries(dish.lines).map(([k, line]) => (
        <div key={k} className="review-ingredient">
          <div>
            {ingredient(k)!.name}
            <small>
              {ingredient(k)!.state} · Ingredient v{ingredient(k)!.version}
            </small>
          </div>
          <div>
            <b>{portions(serving.quantities[k], k)}</b>
            <small>
              {typeof line === 'object'
                ? portions(line.min, k) +
                  ' – ' +
                  portions(line.max, k) +
                  ' in ' +
                  portions(line.step, k) +
                  ' steps'
                : 'Fixed'}
            </small>
          </div>
        </div>
      ))}
      <h3>Household exclusions</h3>
      {blocked.length ? (
        <p className="notice">
          {blocked.join(' · ')}. This dish will be unavailable for meals involving these diners.
        </p>
      ) : (
        <p>No matches with the current diners’ exclusions.</p>
      )}
      <p className="muted">
        {allergens.length ? 'Tagged ingredients · ' + allergens.join(', ') + '. ' : ''}Review all
        ingredients, product labels and preparation steps.
      </p>
      <h3>Instructions</h3>
      {form.tools && <p>{form.tools}</p>}
      <ol>
        {form.directions
          .split('\n')
          .filter((s) => s.trim())
          .map((s, i) => (
            <li key={i}>{s}</li>
          ))}
      </ol>
      <p className="muted">
        Approval makes this version available for future plans and swaps. Saved meals and logged intake stay
        as they are.
      </p>
    </div>
  )
}
export function RecipeEditor({
  start,
  close,
  finish,
}: {
  start: EditorStart
  close: () => void
  finish: (message: string, approved: boolean) => void
}) {
  const { library, save } = useCookbook()
  const [root] = useState(() => start.root ?? newId('dish'))
  const version = numberOf(latest(library.editions).get(root) ?? '') + 1
  const [form, setForm] = useState(start.form ?? blankForm)
  const [stage, setStage] = useState<'import' | 'edit' | 'review'>(start.importing ? 'import' : 'edit')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const edit = (fields: Partial<RecipeForm>) => {
    setForm({ ...form, ...fields })
    setError('')
    setConfirmed(false)
  }
  function move(next: typeof stage) {
    setError('')
    setStage(next)
    window.scrollTo(0, 0)
  }
  function parse() {
    try {
      setForm(importRecipe(text))
      move('edit')
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  function commit(approved: boolean) {
    try {
      if (approved && !confirmed) return
      const next = saveRecipe(library, root, form, approved)
      save(next, () =>
        finish(
          approved
            ? form.name.trim() + ' · Version ' + version + ' added to your household recipes.'
            : 'Draft saved. Resume it from Recipes.',
          approved,
        ),
      )
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  const back =
    stage === 'review'
      ? () => {
          setConfirmed(false)
          move('edit')
        }
      : close
  return (
    <div className="recipe-editor">
      <div className="library-header">
        <div>
          <div className="kicker">Household kitchen</div>
          <h1>
            {stage === 'import'
              ? 'Import recipe'
              : stage === 'review'
                ? 'Review recipe'
                : version > 1
                  ? 'Edit recipe'
                  : 'Add recipe'}
          </h1>
        </div>
        <button type="button" className="k-button" onClick={back}>
          <ArrowLeft size={16} />
          {stage === 'review' ? 'Edit recipe' : 'Cancel'}
        </button>
      </div>
      <div className="panel">
        {stage === 'import' ? (
          <>
            <h2>Bring a recipe from your kitchen</h2>
            <p>
              Paste a title, serving count and ingredients, then put the steps under “Instructions”. You can
              also load a text file, Recipe JSON or a Meal Tally recipe.
            </p>
            <div className="recipe-actions">
              <label className="k-button">
                <FileUp size={16} /> Choose file
                <input
                  type="file"
                  aria-label="Recipe file"
                  accept=".txt,.json,.jsonld,text/plain,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    setError('')
                    try {
                      if (file.size > 100000) throw Error()
                      setText(await file.text())
                    } catch {
                      setError('Choose a readable recipe file under 100 KB.')
                    }
                  }}
                />
              </label>
              <button
                className="text-link"
                onClick={() => {
                  setText(example)
                  setError('')
                }}
              >
                Use an example
              </button>
            </div>
            <label>
              Recipe text
              <textarea
                rows={12}
                placeholder={example}
                value={text}
                maxLength={100000}
                onChange={(e) => {
                  setText(e.target.value)
                  setError('')
                }}
              />
            </label>
          </>
        ) : stage === 'review' ? (
          <>
            <ReviewRecipe form={form} version={version} />
            <label className="confirm-recipe">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{' '}
              I checked the ingredients, preparation states, portions and instructions.
            </label>
          </>
        ) : (
          <>
            <label>
              Recipe name
              <input
                value={form.name}
                maxLength={110}
                placeholder="e.g. Lemon and herb chicken"
                onChange={(e) => edit({ name: e.target.value })}
              />
            </label>
            <div className="editor-pair">
              <label>
                Meal
                <select
                  value={form.tier}
                  onChange={(e) => edit({ tier: e.target.value as RecipeForm['tier'] })}
                >
                  {Object.entries(tiers).map(([key, label]) => (
                    <option value={key} key={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Servings
                <input
                  value={form.serves}
                  inputMode="numeric"
                  maxLength={2}
                  onChange={(e) => edit({ serves: e.target.value })}
                />
              </label>
            </div>
            <label>
              Source (optional)
              <input
                value={form.source}
                maxLength={500}
                placeholder="Cookbook, family recipe or website"
                onChange={(e) => edit({ source: e.target.value })}
              />
            </label>
            <h2>Ingredients</h2>
            <p>
              Enter amounts for the whole recipe. Match each food to its listed state and unit. Use a
              decimal or fraction. Set ranges for ingredients the planner can adjust.
            </p>
            {form.items.map((row, i) => (
              <IngredientRow
                key={i}
                index={i + 1}
                item={row}
                remove={() => edit({ items: form.items.filter((_, n) => n !== i) })}
                change={(item) => edit({ items: form.items.map((x, n) => (n === i ? item : x)) })}
              />
            ))}
            <button
              type="button"
              className="k-button"
              disabled={form.items.length >= 50}
              onClick={() => edit({ items: [...form.items, emptyItem()] })}
            >
              <Plus size={16} /> Add ingredient
            </button>
            <h2>Preparation</h2>
            <label>
              Equipment (optional)
              <input value={form.tools} maxLength={350} onChange={(e) => edit({ tools: e.target.value })} />
            </label>
            <label>
              Instructions
              <textarea
                value={form.directions}
                maxLength={12000}
                rows={6}
                placeholder="One step per line"
                onChange={(e) => edit({ directions: e.target.value })}
              />
            </label>
          </>
        )}
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="recipe-actions">
          {stage === 'import' ? (
            <button className="primary" onClick={parse}>
              Read recipe <ArrowRight size={17} />
            </button>
          ) : (
            <>
              <button className="secondary" onClick={() => commit(false)}>
                Save draft
              </button>
              {stage === 'edit' ? (
                <button
                  className="primary"
                  onClick={() => {
                    const message = issue(form)
                    if (message) setError(message)
                    else move('review')
                  }}
                >
                  Review recipe <ArrowRight size={17} />
                </button>
              ) : (
                <button className="primary" disabled={!confirmed} onClick={() => commit(true)}>
                  <Check size={18} /> Approve recipe
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
