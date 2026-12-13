import { useState } from 'react'
import { Baby, ChevronRight, MinusCircle, UserRound, Utensils } from 'lucide-react'
import { dinerError, newId, newProfile, type Home } from '../../app/household'
import { labels, portions } from '../../app/sample'
import { familyServing } from '../../domain/nutrition/family'
import { catalog } from '../../domain/catalog/generated'
import { Exclusions } from './ProfileForm'
import { Field } from './Fields'
import type { Diner } from '../../domain/nutrition/types'

const chart =
  'https://foodbuyingguide.fns.usda.gov/Content/TablesFBG/Chart4B_FBG_CACFP_Meal_Pattern_for_Children_and_Adults_Lunch_and_Supper.pdf'
const guide = {
  '1-2': ['1 oz eq', '½ oz eq', '⅛ cup', '⅛ cup', '4 fl oz'],
  '3-5': ['1½ oz eq', '½ oz eq', '¼ cup', '¼ cup', '6 fl oz'],
  '6-12': ['2 oz eq', '1 oz eq', '½ cup', '¼ cup', '8 fl oz'],
  '13-17': ['2 oz eq', '1 oz eq', '½ cup', '¼ cup', '8 fl oz'],
}
const components = ['Meat or alternate', 'Grains', 'Vegetables', 'Fruit', 'Milk']
export const amounts = ['Choose an amount', '¼', '½', '¾', '1', '1¼', '1½', '1¾', '2']

export function Roster({
  home,
  change,
  open,
}: {
  home: Home
  change: (home: Home) => void
  open: (id: string) => void
}) {
  const [confirm, setConfirm] = useState('')
  const people = { ...home.profiles, ...home.family }
  const planned = Object.keys(home.profiles)
  function add(kind: 'planned' | 'adult' | 'child') {
    const namePrefix = kind === 'child' ? 'Child' : 'Adult'
    let n = 1
    while (Object.values(people).some((p) => p.name === namePrefix + ' ' + n)) n++
    const name = namePrefix + ' ' + n
    setConfirm('')
    if (kind === 'planned') {
      const id = newId('adult')
      change({ ...home, profiles: { ...home.profiles, [id]: newProfile(name) } })
    } else {
      const id = newId('family')
      const diner: Diner = {
        name,
        kind,
        ageBand: null,
        quarters: kind === 'child' ? 0 : 4,
        slots: [2],
        exclude: [],
      }
      change({ ...home, family: { ...home.family, [id]: diner } })
    }
  }
  function remove(id: string) {
    const profiles = { ...home.profiles },
      family = { ...home.family }
    delete profiles[id]
    delete family[id]
    change({ ...home, profiles, family, lead: id === home.lead ? Object.keys(profiles)[0] : home.lead })
    setConfirm('')
  }
  return (
    <section className="form-block roster">
      <h3>Who’s eating?</h3>
      <p className="muted">
        Add a plan for each adult measuring portions. Family adults and children share the food without
        tracking. Keep at least one adult plan.
      </p>
      {Object.entries(people).map(([id, p]) => {
        const diner = home.family[id]
        const Icon = !diner ? UserRound : diner.kind === 'child' ? Baby : Utensils
        const title = !diner ? 'Adult plan' : diner.kind === 'child' ? 'Child' : 'Family adult'
        return (
          <div className="roster-row" key={id}>
            {confirm === id ? (
              <>
                <span>
                  Remove {p.name} from this setup?
                  {!diner && ' Saving the household will also delete their weight and intake history.'}
                </span>
                <button type="button" onClick={() => setConfirm('')}>
                  Keep
                </button>
                <button type="button" onClick={() => remove(id)}>
                  Remove
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="person"
                  aria-label={'Edit ' + p.name}
                  onClick={() => open(id)}
                >
                  <Icon size={19} />
                  <span>
                    <strong>{p.name || title}</strong>
                    <small>
                      {title}
                      {id === home.lead ? ' · Menu lead' : ''}
                      {diner && dinerError(diner) ? ' · Needs setup' : ''}
                    </small>
                  </span>
                  <ChevronRight size={16} />
                </button>
                {(diner || planned.length > 1) && (
                  <button
                    className="remove"
                    type="button"
                    aria-label={'Remove ' + p.name}
                    onClick={() => setConfirm(id)}
                  >
                    <MinusCircle size={17} />
                  </button>
                )}
              </>
            )}
          </div>
        )
      })}
      <div className="add-people">
        <button type="button" onClick={() => add('planned')}>
          Add adult plan
        </button>
        <button type="button" onClick={() => add('adult')}>
          Add family adult
        </button>
        <button type="button" onClick={() => add('child')}>
          Add child
        </button>
      </div>
    </section>
  )
}

export function ServingGuide({ band }: { band: NonNullable<Diner['ageBand']> }) {
  return (
    <div className="guide">
      <strong>Lunch and dinner reference · Ages {band.replace('-', '–')}</strong>
      <dl>
        {components.map((component, i) => (
          <div key={component}>
            <dt>{component}</dt>
            <dd>{guide[band][i]}</dd>
          </div>
        ))}
      </dl>
      <p>
        These are{' '}
        <a href={chart} target="_blank" rel="noreferrer">
          USDA program minimums
        </a>{' '}
        by food group. Ounce equivalents vary by food. This guide doesn’t set an intake target or certify
        the recipe as a complete meal.
      </p>
      <p>
        Start small and{' '}
        <a
          href="https://www.healthychildren.org/English/healthy-living/nutrition/Pages/Making-Sure-Your-Child-is-Eating-Enough.aspx"
          target="_blank"
          rel="noreferrer"
        >
          let the child decide how much to eat
        </a>
        . {band === '13-17' ? 'Teens may need larger portions.' : ''}
      </p>
      {(band === '1-2' || band === '3-5') && (
        <p>
          Check texture and size before serving. Avoid whole nuts and hard chunks.{' '}
          <a
            href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html"
            target="_blank"
            rel="noreferrer"
          >
            CDC choking prevention
          </a>
        </p>
      )}
    </div>
  )
}

export function DinerForm({ value: d, change }: { value: Diner; change: (d: Diner) => void }) {
  const update = (fields: Partial<Diner>) => change({ ...d, ...fields })
  const error = dinerError(d)
  const example = d.quarters ? familyServing(catalog, 'greek', d).quantities : null
  return (
    <>
      <p className="muted">
        Include {d.name || 'this person'} in shared dishes, even when a parent skips a meal. There are no
        calorie goals or fasting rules here.
      </p>
      <div className="fields">
        <Field text label="Display name" value={d.name} onChange={(name) => update({ name })} />
        {d.kind === 'child' && (
          <label className="field">
            Age group
            <select
              value={d.ageBand ?? ''}
              onChange={(e) => update({ ageBand: (e.target.value || null) as Diner['ageBand'] })}
            >
              <option value="">Choose an age group</option>
              {Object.keys(guide).map((band) => (
                <option key={band} value={band}>
                  {band.replace('-', '–')} years
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {d.ageBand && <ServingGuide band={d.ageBand} />}
      <section className="form-block">
        <h3>Food to prepare</h3>
        <p className="muted">
          Choose which meals to include in the family batch. This only changes the shopping and cooking
          amounts.
        </p>
        <div className="chips" role="group" aria-label="Meals to include">
          {labels.map((label, slot) => {
            const on = d.slots.includes(slot)
            return (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  update({ slots: on ? d.slots.filter((n) => n !== slot) : [...d.slots, slot].sort() })
                }
              >
                {label}
              </button>
            )
          })}
        </div>
        <div className="fields">
          <label className="field">
            Extra per shared dish
            <select value={d.quarters} onChange={(e) => update({ quarters: Number(e.target.value) })}>
              {amounts.map((label, i) => (
                <option key={label} value={i}>
                  {i ? label + ' × recipe serving' : label}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            {example
              ? `For Greek chicken, add ${portions(example.chicken, 'chicken')} cooked chicken and ${portions(example.quinoa, 'quinoa')} cooked quinoa to the batch.`
              : 'Choose a cooking estimate based on appetite and leftovers.'}
          </p>
        </div>
        <p className="hint">
          A recipe serving uses the original recipe amounts. Changing an adult’s diet won’t resize the
          family portion.
        </p>
      </section>
      <Exclusions values={d.exclude} change={(exclude) => update({ exclude })} />
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
