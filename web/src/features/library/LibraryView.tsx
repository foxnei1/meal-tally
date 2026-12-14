import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  ChevronRight,
  Search,
  Undo2,
  FileUp,
  Plus,
} from 'lucide-react'
import { type Calendar, type PlannedWeek } from '../../app/calendar'
import { date } from '../../domain/nutrition/schedule'
import { storageMessage, type LocalPlan } from '../../data/localStorageRepository'
import { recipe, labels } from '../../app/sample'
import {
  baseMeal,
  choices,
  conflicts,
  diners,
  menuAt,
  nutrition,
  original,
  previewSwap,
  recipeIds as seedIds,
  search,
  sourceFor,
  type Selection,
} from '../../app/swaps'
import { catalog } from '../../domain/catalog/generated'
import { Plate } from '../planner/Meals'
import { RecipeDetails } from './RecipeDetails'
import { SwapReview } from './SwapReview'
import './library.css'

import { copyForm, latest, rootOf, summary } from '../../domain/catalog/library'
import { RecipeEditor, type EditorStart } from './RecipeEditor'
import { Score, useCookbook } from './Ratings'
const categories = ['A', 'B', 'C', 'D'] as const
type Props = {
  saved: LocalPlan
  dates: Calendar
  member: string
  initial?: Selection
  fallback: Selection
  leave: () => void
  apply: (selection: Selection, id: string, after: PlannedWeek) => void
}

export function LibraryView({ saved, dates, member, initial, fallback, leave, apply }: Props) {
  const { library, save } = useCookbook()
  const [discard, confirmDiscard] = useState<string>()
  function discardDraft(root: string) {
    const pending = { ...library.drafts }
    delete pending[root]
    try {
      save({ ...library, drafts: pending }, () => {
        note('Draft discarded.')
        confirmDiscard(undefined)
      })
    } catch (e) {
      note(storageMessage(e))
    }
  }
  const { editions, drafts } = library
  const recipeIds = [...latest(editions).values(), ...seedIds]
  const [start, edit] = useState<EditorStart>()
  const [notice, note] = useState('')
  const [filter, filterBy] = useState('')
  function begin(value: EditorStart) {
    setDetails(undefined)
    note('')
    edit(value)
    window.scrollTo(0, 0)
  }
  const [choose, setChoose] = useState(!!initial)
  const [selection, setSelection] = useState(initial ?? fallback)
  const [text, setText] = useState('')
  const [tier, setTier] = useState('')
  const [details, setDetails] = useState<string>()
  const [candidate, setCandidate] = useState<string>()
  const [fits, setFits] = useState(false)
  const { settings } = saved
  const home = settings.home
  const people = { ...home.profiles, ...home.family }
  const data = dates.weeks[selection.index]
  const { day, slot, source } = selection
  const active = menuAt(data.week, selection)
  const base = original(settings, data, selection)
  const sources = choices(data.week, slot)
  const participating = diners(data, selection)
  const names = participating.map((id) => people[id].name).join(', ')
  const after = useMemo(
    () => (candidate ? previewSwap(data, selection, candidate) : undefined),
    [data, selection, candidate],
  )
  const datesList = dates.weeks.flatMap((w) => w.plans[w.week.lead].dates)
  const selectedIndex = selection.index * 7 + day
  const options = recipeIds.filter(
    (k) =>
      (!choose || recipe(k, editions).slot === slot) &&
      k !== (choose ? active : '') &&
      (!tier || recipe(k, editions).tier === tier) &&
      (!filter ||
        (filter === 'household'
          ? !!editions[k]
          : filter === 'rated'
            ? !!summary(library, k).count
            : !summary(library, k).count)) &&
      search(k, text, editions),
  )
  const tiers = categories.filter(
    (t) =>
      !choose || recipeIds.some((k) => recipe(k, editions).tier === t && recipe(k, editions).slot === slot),
  )
  function reset() {
    filterBy('')
    setTier('')
    setFits(false)
    setText('')
  }
  function browse(value: boolean) {
    setChoose(value)
    setCandidate(undefined)
    reset()
  }
  function pick(id: string) {
    setDetails(undefined)
    if (!choose) {
      const slot = recipe(id, editions).slot
      setSelection({ ...selection, slot, source: sourceFor(data.week, slot, member) })
      setChoose(true)
      reset()
    }
    setCandidate(id)
    window.scrollTo(0, 0)
  }
  function cancel() {
    setCandidate(undefined)
    window.scrollTo(0, 0)
  }
  if (start)
    return (
      <RecipeEditor
        start={start}
        close={() => {
          edit(undefined)
          window.scrollTo(0, 0)
        }}
        finish={(message, approved) => {
          edit(undefined)
          reset()
          note(message)
          if (approved) filterBy('household')
          window.scrollTo(0, 0)
        }}
      />
    )
  const recipeModal = details && (
    <RecipeDetails
      id={details}
      close={() => setDetails(undefined)}
      plan={candidate ? undefined : () => pick(details)}
      issues={conflicts(home, choose ? participating : [member], details, editions)}
      edit={
        choose
          ? undefined
          : () => {
              const root = editions[details] ? rootOf(details) : undefined
              begin({ root, form: (root && drafts[root]) || copyForm(details, editions) })
            }
      }
    />
  )
  return (
    <>
      <div className="library-header">
        <div>
          <div className="kicker">Mediterranean kitchen</div>
          <h1>{candidate ? 'Review swap' : choose ? 'Swap a meal' : 'Recipe library'}</h1>
        </div>
        {candidate ? (
          <button className="k-button" onClick={cancel}>
            <ArrowLeft size={16} />
            Other recipes
          </button>
        ) : (
          <div className="recipe-mode" role="group" aria-label="Recipe view">
            <button onClick={() => browse(false)} aria-pressed={!choose}>
              <BookOpen size={16} />
              Browse
            </button>
            <button onClick={() => browse(true)} aria-pressed={choose}>
              <ArrowLeftRight size={16} />
              Swap a meal
            </button>
          </div>
        )}
      </div>
      {!choose && (
        <>
          <div className="cookbook-tools">
            <button className="primary" onClick={() => begin({})}>
              <Plus size={17} /> Add recipe
            </button>
            <button className="k-button" onClick={() => begin({ importing: true })}>
              <FileUp size={16} /> Import recipe
            </button>
            <select
              aria-label="Recipe collection"
              value={filter}
              onChange={(e) => filterBy(e.target.value)}
            >
              <option value="">All collections</option>
              <option value="household">Household recipes</option>
              <option value="rated">Rated</option>
              <option value="unrated">Unrated</option>
            </select>
          </div>
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {Object.entries(drafts).map(([root, form]) => (
            <div className="draft-row panel" key={root}>
              <strong>{form.name || 'Untitled recipe'}</strong>
              {discard === root ? (
                <>
                  <span>Discard this draft?</span>
                  <button className="text-link" onClick={() => confirmDiscard(undefined)}>
                    Keep draft
                  </button>
                  <button className="k-button" onClick={() => discardDraft(root)}>
                    Confirm discard
                  </button>
                </>
              ) : (
                <>
                  <button className="text-link" onClick={() => confirmDiscard(root)}>
                    Discard
                  </button>
                  <button className="k-button" onClick={() => begin({ root, form })}>
                    Resume draft
                  </button>
                </>
              )}
            </div>
          ))}
        </>
      )}
      {choose && (
        <section className="panel meal-picker">
          <div className="meal-selectors">
            <label className="field">
              Date
              <select
                value={selectedIndex}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  setSelection({ ...selection, index: Math.floor(n / 7), day: n % 7 })
                }}
              >
                {datesList.map((d, i) => (
                  <option key={d} value={i}>
                    {i === dates.todayIndex ? 'Today · ' : ''}
                    {date(d).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Meal
              <select
                value={slot}
                onChange={(e) => {
                  const slot = Number(e.target.value)
                  setCandidate(undefined)
                  setSelection({
                    ...selection,
                    slot,
                    source: sourceFor(data.week, slot, source === 'household' ? member : source),
                  })
                  reset()
                }}
              >
                {labels.map((label, i) => (
                  <option key={i} value={i}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Menu
              <select
                value={source}
                onChange={(e) => setSelection({ ...selection, source: e.target.value })}
              >
                {sources.map((id) => (
                  <option key={id} value={id}>
                    {id === 'household' ? 'Household' : people[id].name + ' only'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="active-dish">
            {!candidate && <Plate id={active} />}
            <div>
              {!candidate && <b>Replacing {recipe(active, editions).name}</b>}
              <p>{names ? 'For ' + names : 'No diners scheduled. This changes the menu only.'}</p>
            </div>
            {base !== active && candidate !== base && (
              <button className="restore-meal" onClick={() => pick(base)}>
                <Undo2 size={15} />
                Restore {recipe(base, editions).name}
              </button>
            )}
            {!candidate && initial && (
              <button className="restore-meal" onClick={leave}>
                Cancel
              </button>
            )}
          </div>
        </section>
      )}
      {candidate && after ? (
        <SwapReview
          key={selectedIndex + source + candidate}
          saved={saved}
          before={data}
          after={after}
          selection={selection}
          show={setDetails}
          cancel={cancel}
          apply={() => apply(selection, candidate, after)}
        />
      ) : (
        <>
          <div className="recipe-filters">
            <div className="recipe-search">
              <Search size={18} />
              <input
                type="search"
                aria-label="Search recipes"
                placeholder="Recipe or ingredient"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            {tiers.length > 1 && (
              <div className="tier-filters" role="group" aria-label="Recipe tiers">
                <button aria-pressed={!tier} onClick={() => setTier('')}>
                  All {choose ? 'options' : 'recipes'}
                </button>
                {tiers.map((t) => (
                  <button key={t} aria-pressed={tier === t} onClick={() => setTier(t)}>
                    <b>{t}</b>
                    {t === 'A' ? 'Everyday' : t === 'B' ? 'Hearty' : catalog.tiers[t]}
                  </button>
                ))}
              </div>
            )}
            {choose && (
              <label className="fits-only">
                <input type="checkbox" checked={fits} onChange={(e) => setFits(e.target.checked)} />
                Fits targets only
              </label>
            )}
          </div>
          <RecipeGrid
            key={choose ? selectedIndex + ':' + slot + source : 'browse'}
            saved={saved}
            data={data}
            selection={selection}
            choose={choose}
            fits={fits}
            options={options}
            people={choose ? participating : [member]}
            open={choose ? pick : setDetails}
            reset={reset}
          />
        </>
      )}
      {recipeModal}
    </>
  )
}

type Status = 'Fits targets' | 'Review' | 'Excluded' | 'No fit'
type GridProps = {
  saved: LocalPlan
  data: PlannedWeek
  selection: Selection
  choose: boolean
  fits: boolean
  options: string[]
  people: string[]
  open: (key: string) => void
  reset: () => void
}
function RecipeGrid({ saved, data, selection, choose, fits, options, people, open, reset }: GridProps) {
  const [checks, setChecks] = useState<Partial<Record<string, Status>>>({})
  const {
    library: { editions },
  } = useCookbook()
  const home = saved.settings.home
  const current = menuAt(data.week, selection)
  // Check a full week per candidate and yield between recipes. Unmounting the
  // grid on a date, slot or scope change cancels the previous search.
  useEffect(() => {
    if (!choose) return
    const ids = [...latest(editions).values(), ...seedIds].filter(
      (key) => recipe(key, editions).slot === selection.slot && key !== current,
    )
    const dinersForMeal = diners(data, selection)
    let job: number
    function step() {
      const id = ids.shift()
      if (!id) return
      let status: Status = 'Excluded'
      if (!conflicts(home, dinersForMeal, id, editions).length) {
        const result = previewSwap(data, selection, id)
        status =
          result.status === 'optimal'
            ? 'Fits targets'
            : result.status === 'approximate'
              ? 'Review'
              : 'No fit'
      }
      setChecks((old) => ({ ...old, [id]: status }))
      if (ids.length) job = window.setTimeout(step, 0)
    }
    job = window.setTimeout(step, 0)
    return () => window.clearTimeout(job)
  }, [choose, selection, current, data, home, editions])
  const list = fits ? options.filter((key) => checks[key] === 'Fits targets') : options
  const pending = choose && options.some((id) => !checks[id])
  return (
    <>
      <div className="recipe-count">
        <b>
          {list.length} {list.length === 1 ? 'recipe' : 'recipes'}
        </b>
        <span>{pending ? 'Checking weekly fit…' : 'Nutrition shown per base serving'}</span>
      </div>
      {!list.length && !pending && (
        <section className="panel no-recipes">
          <h2>No matching recipes</h2>
          <p className="muted">Try another ingredient or view the other options.</p>
          <button className="k-button" onClick={reset}>
            Clear filters
          </button>
        </section>
      )}
      <div className="recipe-grid">
        {list.map((key) => {
          const dish = recipe(key, editions),
            n = nutrition(baseMeal(key, editions))
          const blocked = conflicts(home, people, key, editions)
          const state = blocked.length ? 'Excluded' : choose ? (checks[key] ?? 'Checking…') : null
          return (
            <button
              className="recipe-card panel"
              key={key}
              onClick={() => open(key)}
              aria-label={(choose ? 'Preview ' : 'Open ') + dish.name}
            >
              <div className="dish-image">
                <Plate id={key} large />
                <span>
                  {editions[key] ? 'Household v' + dish.version + ' · ' : ''}
                  {labels[dish.slot]} · {dish.tier}
                </span>
              </div>
              <div className="dish-caption">
                <strong>{dish.name}</strong>
                <p>
                  {n.energy} kcal · {n.protein} g protein · {n.fiber} g fiber
                </p>
                <Score dish={key} />
                <div className="recipe-card-bottom">
                  {state ? (
                    <span
                      className={
                        'recipe-status ' +
                        (state === 'Fits targets'
                          ? 'fits'
                          : state === 'Excluded' || state === 'No fit'
                            ? 'blocked'
                            : '')
                      }
                    >
                      {state}
                    </span>
                  ) : (
                    <span>View recipe</span>
                  )}
                  <ChevronRight size={17} />
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </>
  )
}
