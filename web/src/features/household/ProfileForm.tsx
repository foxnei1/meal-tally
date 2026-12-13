import { useState } from 'react'
import { Check, X } from 'lucide-react'
import {
  displayRate,
  adjustment,
  goalNames,
  kgPerLb,
  profilePreview,
  tags,
  type Profile,
  type Routine,
} from '../../app/household'
import { fmt, weekdays } from '../../app/sample'
import { catalog } from '../../domain/catalog/generated'
import { q } from '../../domain/nutrition/exact'
import { windows, Toggle } from '../../components/ScheduleControls'
import { Choices, Field, Select } from './Fields'

const activities = {
  '1.2': 'Sedentary · 1.2',
  '1.375': 'Lightly active · 1.375',
  '1.55': 'Moderately active · 1.55',
  '1.725': 'Very active · 1.725',
}
const foods = Object.entries(catalog.ingredients).sort((a, b) => a[1].name.localeCompare(b[1].name))

export function Exclusions({ values, change }: { values: string[]; change: (ids: string[]) => void }) {
  const [filter, setFilter] = useState('')
  function chip([key, label]: [string, string]) {
    const chosen = values.includes(key)
    return (
      <button
        type="button"
        key={key}
        aria-pressed={chosen}
        onClick={() => change(chosen ? values.filter((k) => k !== key) : [...values, key])}
      >
        {chosen && <Check size={14} />}
        {label}
      </button>
    )
  }
  const matches = foods.filter(([, item]) => item.name.toLowerCase().includes(filter.toLowerCase().trim()))
  return (
    <div className="preferences">
      <h3>Food exclusions</h3>
      <p className="muted">
        Excluded foods block a meal for this person. Ingredient tags can’t verify kitchen cross-contact.
      </p>
      <div className="chips">{Object.entries(tags).map(chip)}</div>
      <details open={values.some((id) => !(id in tags)) || undefined}>
        <summary>Individual ingredients ({values.filter((id) => !(id in tags)).length})</summary>
        <input
          type="search"
          placeholder="Find an ingredient"
          aria-label="Find an ingredient"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className="chips food-chips">
          {matches.map(([id, item]) => chip([id, item.name]))}
          {!matches.length && <p className="muted">No matching ingredients</p>}
        </div>
      </details>
    </div>
  )
}

function RoutineForm({ value, change }: { value: Routine; change: (r: Routine) => void }) {
  const event = (field: 'fast' | 'feast' | 'refeed', label: string) => {
    const day = value[field]
    const key = field === 'fast' ? 'lastFast' : 'lastFeast'
    return (
      <div className="field">
        <div className="routine-label">
          {label}
          {field !== 'refeed' && (
            <Toggle
              on={day !== null}
              label={label}
              toggle={() => change({ ...value, [field]: day !== null ? null : value[key] })}
            />
          )}
        </div>
        {day === null ? (
          <div className="off">Off</div>
        ) : (
          <select
            aria-label={label + ' weekday'}
            value={day}
            onChange={(e) => {
              const selected = Number(e.target.value)
              const next = { ...value, [field]: selected }
              if (field !== 'refeed') next[key] = selected
              change(next)
            }}
          >
            {weekdays.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>
    )
  }
  return (
    <section className="form-block">
      <h3>Usual schedule</h3>
      <p className="muted">These defaults repeat each week. Use Schedule to change just one week.</p>
      <div className="fields">
        <div className="field">
          <div className="routine-label">
            Daily 18:6
            <Toggle
              label="Daily 18:6"
              on={value.daily_18_6}
              toggle={() => change({ ...value, daily_18_6: !value.daily_18_6 })}
            />
          </div>
          {value.daily_18_6 ? (
            <select
              aria-label="Daily eating window"
              value={value.window_start}
              onChange={(e) => change({ ...value, window_start: e.target.value })}
            >
              {windows.map(({ time, label }) => (
                <option key={time} value={time}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <div className="off">Flexible meal times</div>
          )}
        </div>
        {event('fast', 'Fast day')}
        {event('refeed', 'Refeed day')}
        {event('feast', 'Feast day')}
      </div>
    </section>
  )
}

export function ProfileForm({ profile: p, change }: { profile: Profile; change: (p: Profile) => void }) {
  const [hadChanges] = useState(() => Object.keys(p.adjustments).length > 0)
  const update = (updates: Partial<Profile>) => {
    const reset = Object.keys(updates).some(
      (k) =>
        [
          'goal',
          'rate',
          'source',
          'age',
          'activity',
          'height',
          'weight',
          'equation',
          'average',
          'maintenance',
          'target',
        ].includes(k) &&
        (updates[k as keyof Profile] !== p[k as keyof Profile] ||
          (k === 'rate' && p.rateUnits !== p.units)),
    )
    change({ ...p, ...updates, adjustments: reset ? {} : p.adjustments })
  }
  const weightUnit = p.units === 'us' ? 'lb' : 'kg'
  const units = (
    <Select
      label="Units"
      value={p.units}
      options={{ us: 'Pounds and inches', metric: 'Kilograms and cm' }}
      onChange={switchUnits}
    />
  )
  const us = p.units === 'us'
  const result = profilePreview(p)
  function switchUnits(units: Profile['units']) {
    if (units === p.units) return
    function convert(value: string, scale: number) {
      if (!value || !Number.isFinite(Number(value))) return ''
      return String(Number((Number(value) * (us ? scale : 1 / scale)).toFixed(4)))
    }
    const convertMass = (v: string) => convert(v, Number(kgPerLb))
    change({
      ...p,
      units,
      rateUnits: p.rateUnits ?? p.units,
      target: convertMass(p.target),
      weight: convertMass(p.weight),
      height: convert(p.height, 2.54),
    })
  }
  const field = (
    key:
      | 'age'
      | 'weight'
      | 'height'
      | 'maintenance'
      | 'average'
      | 'rate'
      | 'target'
      | 'goalWeight'
      | 'factor'
      | 'protein'
      | 'fiber',
    label: string,
    placeholder?: string,
  ) => (
    <Field
      label={label}
      value={key === 'rate' ? displayRate(p) : p[key]}
      onChange={(v) => update(key === 'rate' ? { rate: v, rateUnits: p.units } : { [key]: v })}
      placeholder={placeholder}
    />
  )
  return (
    <>
      <Field text label="Display name" value={p.name} onChange={(name) => update({ name })} />
      <section className="form-block">
        <h3>Daily energy</h3>
        <p className="muted">
          Start with a maintenance estimate you know or calculate one from your measurements.
        </p>
        <Choices
          label="Maintenance source"
          value={p.source}
          options={{ known: 'Enter maintenance', estimate: 'Use measurements' }}
          onChange={(source) => update({ source })}
        />
        {p.source === 'estimate' && (
          <div className="fields">
            <Select
              label="Equation"
              value={p.equation}
              options={{ female: 'Female', male: 'Male' }}
              onChange={(equation) => update({ equation })}
            />
            {field('age', 'Age (years)')}
            {units}
            <Select
              label="Activity"
              value={p.activity}
              options={activities}
              onChange={(activity) => update({ activity })}
            />
            {field('weight', us ? 'Weight (lb)' : 'Weight (kg)')}
            {field('height', us ? 'Height (in)' : 'Height (cm)')}
          </div>
        )}
        {p.source === 'known' && (
          <div className="fields">
            {field('maintenance', 'Maintenance (kcal/day)')}
            {units}
          </div>
        )}
      </section>
      <section className="form-block goal-choice">
        <h3>Weight goal</h3>
        <Choices
          label="Weight goal"
          value={p.goal}
          options={goalNames}
          onChange={(goal) => update({ goal })}
        />
        <div className="fields">
          {p.source === 'known' && field('weight', 'Starting weight (' + weightUnit + ')', 'Optional')}
          {field('target', 'Target weight (' + weightUnit + ')', 'Optional')}
          {p.goal === 'manual_average' && field('average', 'Target average (kcal/day)')}
          {(p.goal === 'loss_rate' || p.goal === 'gain_rate') &&
            field(
              'rate',
              (p.goal === 'loss_rate' ? 'Weekly loss' : 'Weekly gain') + ' (' + weightUnit + ')',
            )}
        </div>
        <p className="hint">
          {p.goal === 'manual_average'
            ? 'Set your own daily average across all seven days.'
            : p.goal === 'maintain'
              ? 'The weekly budget starts at estimated maintenance.'
              : 'The weekly rate sets your calorie budget. The target weight is a reference on your progress chart.'}{' '}
          Weigh-ins never change your plan automatically.
        </p>
        {Object.keys(p.adjustments).length > 0 ? (
          <p className="hint">
            Includes an approved change of {adjustment(p) > 0 ? '+' : ''}
            {adjustment(p)} kcal/day from {Object.keys(p.adjustments).sort().at(-1)}. Editing the goal or
            energy inputs resets this change.
          </p>
        ) : (
          hadChanges && (
            <p className="hint">Saving these changes will reset previous calorie adjustments.</p>
          )
        )}
        {p.goal !== 'manual_average' && (
          <p className="hint">
            Planning estimate for adults. For pregnancy, breastfeeding or medical concerns, discuss your
            goals with a clinician.
          </p>
        )}
      </section>
      <section className="form-block">
        <h3>Eating-day minimums</h3>
        <div className="fields">
          <Select
            label="Protein target"
            value={p.proteinMode}
            options={{ grams: 'Enter grams', weight: 'Use goal weight' }}
            onChange={(proteinMode) => update({ proteinMode })}
          />
          {field('fiber', 'Fiber (g)')}
          {p.proteinMode === 'grams' ? (
            field('protein', 'Protein (g)')
          ) : (
            <>
              {field('goalWeight', 'Protein reference weight (lb)')}
              {field('factor', 'Protein (g per lb)')}
            </>
          )}
        </div>
      </section>
      {'energy' in result && (
        <div className="target-strip" aria-live="polite">
          <span>
            Maintenance<b>{fmt(Math.round(q(result.energy.tdee).valueOf()))} kcal</b>
          </span>
          <span>
            Daily average<b>{fmt(Math.round(q(result.energy.average).valueOf()))} kcal</b>
          </span>
          <span>
            Protein<b>{fmt(result.protein_floor_mg / 1000)} g</b>
          </span>
          <span>
            Fiber<b>{fmt(result.fiber_floor_mg / 1000)} g</b>
          </span>
        </div>
      )}
      <RoutineForm value={p.routine} change={(routine) => update({ routine })} />
      <Exclusions values={p.exclude} change={(exclude) => update({ exclude })} />
      {result.error && (
        <p className="notice" role="alert">
          <X size={16} />
          {result.error}
        </p>
      )}
    </>
  )
}
