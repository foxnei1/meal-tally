import * as v from 'valibot'
import { catalog } from './generated'
import {
  blankForm,
  emptyItem,
  formSchema,
  ingredient,
  unitsFor,
  type Item,
  type RecipeForm,
} from './library'

export const example =
  'Blueberry walnut bowl\nServes 2\nMeal: Snack\nIngredients\n300 g plain Greek yogurt\n100 g blueberries\n30 g walnuts\nInstructions\nDivide the yogurt between two bowls.\nTop each bowl with blueberries and walnuts.'
const aliases = new Map<string, string>([
  ['eggs', 'egg'],
  ['large eggs', 'egg'],
  ['greek yogurt', 'yogurt'],
  ['olive oil', 'oil'],
  ['extra virgin olive oil', 'oil'],
  ['feta cheese', 'feta'],
  ['pitas', 'pita'],
  ['bananas', 'banana'],
  ['chicken breasts', 'chicken'],
  ['medjool dates', 'date'],
])
for (const [key, value] of Object.entries(catalog.ingredients)) {
  aliases.set(value.name.toLowerCase(), key)
  if (!['pepper', 'lemon', 'oil', 'steak', 'rice', 'beans'].includes(key)) aliases.set(key, key)
}
const measures: Record<string, string> = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  oz: 'oz',
  ounce: 'oz',
  ounces: 'oz',
  lb: 'lb',
  lbs: 'lb',
  pounds: 'lb',
  pound: 'lb',
  tsp: 'tsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tbsp: 'tbsp',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  each: 'each',
  slices: 'slice',
  slice: 'slice',
  cups: 'cup',
  cup: 'cup',
  ml: 'ml',
}
const fractions: Record<string, string> = {
  '½': '1/2',
  '¼': '1/4',
  '¾': '3/4',
  '⅓': '1/3',
  '⅔': '2/3',
  '⅛': '1/8',
}
function line(original: string): Item {
  const raw = original
    .toLowerCase()
    .replace(/^(?:[*•]\s*|-\s+)/, '')
    .replace(/[½¼¾⅓⅔⅛]/g, (x) => ' ' + fractions[x])
    .trim()
  const [, amount = '', rest = raw] = raw.match(/^(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)\s*(.*)$/) ?? []
  const words = rest.trim().split(/\s+/)
  const first = words[0].replace(/\.$/, '')
  const measure = Object.hasOwn(measures, first) ? measures[first] : ''
  if (measure) words.shift()
  const label = words
    .join(' ')
    .replace(/^of /, '')
    .replace(/,\s*(diced|chopped|sliced)$/, '')
  const state = label.match(/\b(raw|cooked|drained|uncooked|dry)\b/)?.[1]
  const id =
    aliases.get(
      label
        .replace(/\b(raw|cooked|drained)\b/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    ) ?? ''
  const food = ingredient(id)
  const unit = measure || (food?.unit === 'each' ? 'each' : '')
  return {
    ...emptyItem(),
    food: food && (!state || food.state === state) ? id : '',
    amount: food && measure && !unitsFor(food.unit).includes(unit) ? '' : amount,
    unit: food && !unitsFor(food.unit).includes(unit) ? '' : unit,
    original,
  }
}
function tierFor(raw: string): RecipeForm['tier'] {
  return /snack/i.test(raw)
    ? 'C'
    : /hearty/i.test(raw)
      ? 'B'
      : /breakfast|lunch|meal 1|first meal/i.test(raw)
        ? 'A'
        : 'D'
}
function yieldFor(value: string) {
  return (
    value
      .trim()
      .match(/^(?:(?:serves|yield|servings)\s*:?\s*)?(\d{1,2})(?:\s+servings?|\s+people)?$/i)?.[1] ?? ''
  )
}
function directions(value: unknown, depth = 0): string {
  if (depth > 8) throw Error('Too many nested instructions.')
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map((entry) => directions(entry, depth + 1)).join('\n')
  if (value && typeof value === 'object') {
    if ('text' in value) return directions(value.text, depth + 1)
    if ('itemListElement' in value) return directions(value.itemListElement, depth + 1)
  }
  if (value == null) return ''
  throw Error('Couldn’t read every step. Paste the directions as plain text.')
}
function jsonRecipe(value: unknown): RecipeForm {
  if (v.is(formSchema, value)) return value
  const group = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && '@graph' in value
      ? value['@graph']
      : [value]
  if (!Array.isArray(group)) throw Error('Expected a Recipe object.')
  const choices = group.filter(
    (item) => item && typeof item === 'object' && ('recipeIngredient' in item || 'ingredients' in item),
  )
  if (choices.length !== 1) throw Error('Import one recipe with a list of ingredients at a time.')
  const item = choices[0]
  const entries: unknown = item.recipeIngredient ?? item.ingredients
  if (!Array.isArray(entries) || !entries.every((x) => typeof x === 'string'))
    throw Error('Enter each ingredient as a line of text with its quantity and unit.')
  return {
    ...blankForm(),
    name: String(item.name ?? ''),
    serves: yieldFor(String(item.recipeYield ?? item.servings ?? '')),
    tier: tierFor(String(item.recipeCategory ?? item.meal ?? '')),
    source: String(item.url ?? item.source ?? ''),
    tools: String(item.tools ?? ''),
    items: entries.map(line),
    directions: directions(item.recipeInstructions ?? item.instructions),
  }
}
export function importRecipe(raw: string): RecipeForm {
  const text = raw.trim()
  if (!text || text.length > 100000) throw Error('Paste one recipe or choose a file up to 100 KB.')
  let form: RecipeForm
  if (text.startsWith('[') || text.startsWith('{')) {
    let value
    try {
      value = JSON.parse(text)
    } catch {
      throw Error('Invalid JSON. Check the file or paste the recipe as plain text.')
    }
    form = jsonRecipe(value)
  } else {
    form = { ...blankForm(), serves: '', items: [] }
    let steps = false
    const instructions = []
    for (const input of text.split(/\r?\n/)) {
      const t = input.trim()
      if (!t) continue
      if (/^(?:instructions|directions|method|steps|preparation)\s*:?$/i.test(t)) {
        steps = true
        continue
      }
      if (steps) {
        instructions.push(t.replace(/^\d+[.)]\s*/, ''))
        continue
      }
      if (/^ingredients\s*:?$/i.test(t)) continue
      if (/^(?:serves|servings|yield)\b/i.test(t) || /^\d+ servings?$/i.test(t)) {
        form.serves = yieldFor(t)
        continue
      }
      if (/^meal\s*:/i.test(t)) {
        form.tier = tierFor(t)
        continue
      }
      if (/^source\s*:/i.test(t)) {
        form.source = t.replace(/^source\s*:\s*/i, '')
        continue
      }
      if (!form.name && !form.items.length && !/^[\d•*-]/.test(t)) {
        form.name = t.replace(/^title\s*:\s*/i, '')
        continue
      }
      form.items.push(line(t))
    }
    form.directions = instructions.join('\n')
  }
  if (!v.is(formSchema, form))
    throw Error(
      'Check the recipe size. Use up to 50 ingredient lines and 12,000 characters of instructions.',
    )
  return form
}
