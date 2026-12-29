import { Cookbook } from '../features/library/Ratings'
import { emptyLibrary, type Library } from '../domain/catalog/library'
import { PlanHistory } from '../features/history/SavedWeeks'
import { reminderMember, reminderScope } from '../native/notifications'
import { Reminders } from '../native/Reminders'
import { snapshot, publication, mergeHistory } from '../data/history'
import { HouseholdSync } from '../features/sync/HouseholdSync'
import type { Cloud } from '../features/sync/mode'
import type { MemberAccess } from '../features/auth/session'
import { useEffect, useState } from 'react'
import { BackupView } from '../features/backups/BackupView'
import { PriceProvider } from '../features/pricing/PriceContext'
import { LibraryView } from '../features/library/LibraryView'
import { sourceFor, withSwap, diners, type Selection, type OpenSwap } from './swaps'
import { labels, recipe } from './sample'
import { ArrowRight, RotateCcw, UsersRound } from 'lucide-react'
import { PageShell, type Page } from '../components/PageShell'
import { Meals } from '../features/planner/Meals'
import { Summary } from '../features/planner/Summary'
import { WeekView } from '../features/planner/WeekView'
import { ScheduleView } from '../features/planner/ScheduleView'
import { Kitchen, RecheckDialog, type Pending } from '../features/kitchen/Kitchen'
import { reconcile, withBags } from './kitchen'
import { ProgressView } from '../features/progress/ProgressView'
import { PlanBuilder } from '../features/household/PlanBuilder'
import type { Proposal } from './regenerate'
import { HouseholdView } from '../features/household/HouseholdView'
import {
  calendar,
  householdToday,
  initialSettings,
  plannedGap,
  planWeek,
  withSchedule,
  type Calendar,
  type Settings,
} from './calendar'
import {
  loadPlan,
  savePlan,
  storageMessage,
  UnreadablePlan,
  type LocalPlan,
} from '../data/localStorageRepository'
import { namesOf } from './household'
import { NamesContext } from './names'
import type { Adult } from './sample'

function openPlanner(today?: string, account?: string, approved?: LocalPlan) {
  try {
    const saved = approved ?? loadPlan(account)
    try {
      const dates = calendar(today ?? householdToday(saved.settings.home.zone), saved.settings)
      if (dates.weeks.some((week) => week.status === 'infeasible'))
        return {
          saved,
          failure: 'A new week needs a compatible menu. Review your household before continuing.',
        }
      return { saved, dates }
    } catch (e) {
      return { saved, failure: storageMessage(e) }
    }
  } catch (e) {
    return { failure: storageMessage(e), recovery: e instanceof UnreadablePlan ? e : undefined }
  }
}

export function App({
  today,
  account,
  access,
  expires,
}: {
  today?: string
  account?: string
  access?: MemberAccess
  expires?: number
}) {
  if (!account) return <Workspace today={today} />
  return (
    <HouseholdSync account={account} access={access} expires={expires}>
      {(cloud) => <Workspace today={today} account={account} cloud={cloud} />}
    </HouseholdSync>
  )
}
function Workspace({ today, account, cloud }: { today?: string; account?: string; cloud?: Cloud }) {
  const [state, setState] = useState(() => openPlanner(today, account, cloud?.plan))
  const [member, setMember] = useState<Adult>(() => {
    const home = state.saved?.settings.home
    const scheduled = home && reminderMember(account, cloud?.house, Object.keys(home.profiles))
    return scheduled ?? (cloud?.profile && home?.profiles[cloud.profile] ? cloud.profile : home?.lead ?? 'A')
  })
  const [weekIndex, setWeekIndex] = useState(0)
  const [day, setDay] = useState(state.dates?.todayIndex ?? 0)
  const [page, setPage] = useState<Page>('Today')
  const [weighInRequest, setWeighInRequest] = useState(0)
  const [swapStart, setSwapStart] = useState<{ selection: Selection; from: Page }>()
  const [changedMeal, setChangedMeal] = useState<{ date: string; slot: number; name: string }>()
  const [editMember, setEditMember] = useState<string>()
  const [upcoming, setUpcoming] = useState(false)
  const [history, setHistory] = useState<{ day: string; revision?: number }>()
  function openHistory(day: string, revision?: number) {
    setHistory({ day, revision })
    window.scrollTo(0, 0)
  }
  const [builder, setBuilder] = useState<Proposal>()
  const [pending, setPending] = useState<Pending>()
  const prompt = pending ? <RecheckDialog pending={pending} cancel={() => setPending(undefined)} /> : null
  const [error, setError] = useState('')
  const [restored, setRestored] = useState(false)
  const editing = cloud?.editing
  const editingPlan = !!history || !!pending || !!builder || !['Today', 'Week', 'Groceries', 'Reminders'].includes(page)
  useEffect(() => {
    editing?.(editingPlan)
  }, [editing, editingPlan])
  if (cloud && cloud.plan !== state.saved) {
    const updated = openPlanner(today, account, cloud.plan)
    setState(updated)
    if (!cloud.plan.settings.home.profiles[member]) setMember(cloud.plan.settings.home.lead)
    setChangedMeal(undefined)
    setRestored(false)
    return null
  }
  function afterRestore(saved: LocalPlan, dates: Calendar) {
    setState({ saved, dates })
    setMember(saved.settings.home.lead)
    setPending(undefined)
    choose(0, dates.todayIndex)
    setRestored(true)
  }
  const { saved, dates } = state
  if (!saved)
    return (
      <main className="wrap">
        <section className="panel">
          <h1>Couldn’t open your household</h1>
          <p className="notice" role="alert">
            {state.failure}
          </p>
          <button className="cancel" onClick={() => window.location.reload()}>
            Try again
          </button>
        </section>
        {state.recovery && (
          <BackupView account={account} current={state.recovery} today={today} restored={afterRestore} />
        )}
      </main>
    )
  const prior = saved
  const { home } = saved.settings
  function go(next: Page) {
    setHistory(undefined)
    setBuilder(undefined)
    setError('')
    setRestored(false)
    setEditMember(undefined)
    setChangedMeal(undefined)
    setSwapStart(undefined)
    setPage(next)
    window.scrollTo(0, 0)
  }
  function choose(index: number, weekday: number) {
    setWeekIndex(index)
    setDay(weekday)
    setUpcoming(false)
    go('Today')
  }
  function store(next: LocalPlan, nextDates: Calendar, after?: () => void, shoppingOnly = false) {
    const { next: shopping, changed } = reconcile(next.shopping, nextDates, next.pricing)
    const commit = () => {
      const applied = (result: LocalPlan) => {
        setState({ saved: result, dates: nextDates })
        after?.()
      }
      const plan = { ...next, shopping }
      const weeksToSave = publication(prior, dates, plan, nextDates)
      if (weeksToSave.length) plan.history = mergeHistory(plan.history ?? [], weeksToSave)
      if (cloud) cloud.save(plan, applied, shoppingOnly && !changed.length)
      else applied(savePlan(plan, account))
    }
    if (changed.length) setPending({ changes: changed, commit })
    else commit()
  }
  const finishSetup = (settings: Settings, reviewed: Calendar) => {
    const journals = Object.fromEntries(
      Object.entries(saved.journals).filter(([id]) => Object.hasOwn(settings.home.profiles, id)),
    )
    store({ ...saved, journals, settings, configured: true, draft: undefined }, reviewed, () => {
      if (!settings.home.profiles[member]) setMember(settings.home.lead)
      choose(0, reviewed.todayIndex)
    })
  }
  // A library change never publishes a menu or recalculates shopping checks.
  const saveLibrary = (library: Library, done?: () => void) => {
    const next = { ...saved, settings: { ...saved.settings, library } }
    const apply = (result: LocalPlan) => {
      if (!dates) {
        setState({ ...state, saved: result })
        done?.()
        return
      }
      const updated = dates.weeks.map((w) => ({ ...w, week: { ...w.week, editions: library.editions } }))
      setState({ saved: result, dates: { todayIndex: dates.todayIndex, weeks: updated } })
      done?.()
    }
    if (cloud) cloud.save(next, apply)
    else apply(savePlan(next, account))
  }
  if (!dates)
    return (
      <main className="wrap">
        <p role="alert" className="notice">
          {state.failure}
        </p>
        <Cookbook.Provider
          value={{
            library: saved.settings.library ?? emptyLibrary,
            home: saved.settings.home,
            member,
            save: saveLibrary,
          }}
        >
          <HouseholdView
            settings={saved.settings}
            configured={saved.configured}
            today={today}
            save={finishSetup}
          />
        </Cookbook.Provider>
        <BackupView account={account} current={saved} today={today} restored={afterRestore} cloud={cloud} />
        {prompt}
      </main>
    )
  const { todayIndex, weeks } = dates
  const { week, plans } = weeks[weekIndex]
  const plan = plans[member]
  const isToday = weekIndex === 0 && day === todayIndex
  const edit = () => go('Schedule')
  const showWeek = (index: number) => {
    setWeekIndex(index)
    setUpcoming(false)
    go('Week')
  }
  const showUpcoming = () => {
    setUpcoming(true)
    go('Week')
  }
  const setup = () => go('Household')
  const selectionFor = (index: number, day: number, slot: number, source?: string): Selection => ({
    index,
    day,
    slot,
    source: source ?? sourceFor(weeks[index].week, slot, member),
  })
  const openSwap: OpenSwap = (index, day, slot, source) => {
    setSwapStart({ selection: selectionFor(index, day, slot, source), from: page })
    setPage('Recipes')
    setError('')
    window.scrollTo(0, 0)
  }
  const navigate = (next: Page) => {
    let currentDay = todayIndex
    if (['Today', 'Recipes', 'Progress', 'Groceries', 'Prep'].includes(next)) {
      if (!today && householdToday(home.zone) !== weeks[0].plans[member].dates[todayIndex]) {
        const fresh = openPlanner(today, account, cloud?.plan)
        setState(fresh)
        if (fresh.saved && !fresh.saved.settings.home.profiles[member])
          setMember(fresh.saved.settings.home.lead)
        setWeekIndex(0)
        currentDay = fresh.dates?.todayIndex ?? 0
        setDay(currentDay)
      }
    }
    if (next === 'Today') choose(0, currentDay)
    else if (next === 'Week') showWeek(weekIndex)
    else go(next)
  }
  return (
    <NamesContext.Provider value={namesOf(home)}>
      <Cookbook.Provider
        value={{ library: saved.settings.library ?? emptyLibrary, home, member, save: saveLibrary }}
      >
        <PriceProvider
          key={home.lead}
          pricing={saved.pricing}
          save={(pricing, done) => store({ ...saved, pricing }, dates, done)}
        >
          <PageShell
            page={page === 'Today' && !isToday ? 'Week' : page}
            member={member}
            onMember={(id) => {
              setMember(id)
              setChangedMeal(undefined)
              setSwapStart(undefined)
            }}
            go={navigate}
          >
            {page === 'Today' && (
              <Summary
                plan={plan}
                gapHours={plannedGap(weeks, weekIndex, member, plan)?.hours}
                person={week.members[member]}
                day={day}
                setDay={setDay}
                week={() => showWeek(weekIndex)}
              />
            )}
          </PageShell>
          <main className={'wrap ' + page}>
            <Reminders
              key={reminderScope(account, cloud?.house, member)}
              visible={page === 'Reminders'}
              scope={reminderScope(account, cloud?.house, member)}
              member={member}
              plan={saved}
              dates={dates}
              cloud={cloud}
              open={(next) => {
                if (document.querySelector('dialog[open], .sync-content[inert]')) return
                if (editingPlan && !window.confirm('Open the reminder and leave this screen? Unsaved edits may be lost.')) return
                if (next === 'Progress') setWeighInRequest((n) => n + 1)
                setWeekIndex(0)
                navigate(next)
              }}
            />
            {error && (
              <p className="notice" role="alert">
                {error}
              </p>
            )}
            {page === 'Today' && (
              <>
                {restored && (
                  <p className="meal-saved" role="status">
                    Backup restored · {saved.configured ? home.name : 'Sample plan'}
                  </p>
                )}
                {(!saved.configured || saved.draft) && (
                  <div className="welcome">
                    <UsersRound size={23} />
                    {saved.draft ? (
                      <span>
                        <strong>Household draft saved</strong> The current plan is unchanged.
                      </span>
                    ) : (
                      <span>
                        <strong>Exploring the sample plan</strong> Add your own names, targets and meal
                        preferences.
                      </span>
                    )}
                    <button onClick={setup}>
                      {saved.draft ? 'Resume setup' : 'Set up household'} <ArrowRight size={17} />
                    </button>
                  </div>
                )}
                {changedMeal?.date === plan.dates[day] && (
                  <p className="meal-saved" role="status">
                    {labels[changedMeal.slot]} updated · {changedMeal.name}
                  </p>
                )}
                <Meals
                  swap={(slot, source) => openSwap(weekIndex, day, slot, source)}
                  initialSlot={changedMeal?.date === plan.dates[day] ? changedMeal.slot : undefined}
                  key={plan.dates[day] + member}
                  member={member}
                  data={weeks[weekIndex]}
                  day={day}
                  isToday={isToday}
                  changeAdult={setMember}
                  edit={edit}
                  upcoming={showUpcoming}
                />
              </>
            )}
            {builder && (
              <section className="panel setup-panel regeneration">
                <div className="kicker">Household menu</div>
                <h2>Preview your plan</h2>
                <PlanBuilder
                  base={builder}
                  initialWeek={weekIndex}
                  cancel={() => setBuilder(undefined)}
                  save={({ settings, dates }) => {
                    try {
                      store({ ...saved, settings }, dates, () => showWeek(weekIndex))
                    } catch (e) {
                      setError(storageMessage(e))
                    }
                  }}
                />
              </section>
            )}
            {history && (
              <PlanHistory
                key={saved.revision}
                keep={() => {
                  try {
                    const rows = weeks.map((w) => snapshot(saved, w, saved.revision + 1))
                    store({ ...saved, history: mergeHistory(saved.history ?? [], rows) }, dates)
                  } catch (e) {
                    setError(storageMessage(e))
                  }
                }}
                saved={saved}
                cloud={cloud}
                member={member}
                link={history}
                back={() => setHistory(undefined)}
              />
            )}
            {page === 'Week' && !builder && !history && (
              <WeekView
                history={() => openHistory(week.week_start)}
                regenerate={() => {
                  setBuilder({ settings: saved.settings, dates })
                  window.scrollTo(0, 0)
                }}
                swap={openSwap}
                weeks={weeks}
                weekIndex={weekIndex}
                todayIndex={todayIndex}
                upcoming={upcoming}
                showWeek={showWeek}
                showUpcoming={showUpcoming}
                member={member}
                choose={choose}
                edit={edit}
              />
            )}
            {page === 'Recipes' && (
              <LibraryView
                key={member + (swapStart ? 'swap' : 'browse')}
                initial={swapStart?.selection}
                fallback={selectionFor(weekIndex, day, 2)}
                dates={dates}
                saved={saved}
                member={member}
                leave={() => go(swapStart?.from ?? 'Today')}
                apply={(selection, id, after) => {
                  if (after.status !== 'optimal' && after.status !== 'approximate')
                    throw new Error('Choose a compatible recipe.')
                  if (!today && householdToday(home.zone) !== weeks[0].plans[member].dates[todayIndex])
                    throw new Error(
                      'The household date changed. Reopen Recipes to review the current week.',
                    )
                  const { index, day, slot } = selection
                  const settings = withSwap(saved.settings, weeks[index], selection, id)
                  const updated = weeks.slice()
                  updated[index] = after
                  store({ ...saved, settings }, { todayIndex, weeks: updated }, () => {
                    const participants = diners(after, selection)
                    if (!participants.includes(member)) {
                      const first = participants.find((person) => !!after.plans[person])
                      if (first) setMember(first)
                    }
                    choose(index, day)
                    setChangedMeal({
                      date: after.plans[week.lead].dates[day],
                      slot,
                      name: recipe(id, saved.settings.library?.editions).name,
                    })
                  })
                }}
              />
            )}
            {(page === 'Groceries' || page === 'Prep') && (
              <Kitchen
                key={
                  week.week_start +
                  page +
                  Object.keys(home.family).join() +
                  Object.keys(home.profiles).join()
                }
                page={page}
                data={weeks[weekIndex]}
                saved={saved}
                index={weekIndex}
                changeWeek={(i) => {
                  setWeekIndex(i)
                  window.scrollTo(0, 0)
                }}
                navigate={navigate}
                saveChecks={(shopping, singleItem) =>
                  store({ ...saved, shopping }, dates, undefined, singleItem)
                }
                applyBags={(value) => {
                  const next = weeks.slice()
                  next[weekIndex] = value
                  store(
                    { ...saved, settings: withBags(saved.settings, value) },
                    { todayIndex, weeks: next },
                  )
                }}
              />
            )}
            {page === 'Progress' && (
              <div hidden={!!history}>
                <ProgressView
                  history={openHistory}
                  weighInRequest={weighInRequest}
                  key={member + weeks[0].plans[member].dates[todayIndex]}
                  dates={dates}
                  member={member}
                  saved={saved}
                  edit={() => {
                    setup()
                    if (!saved.draft) setEditMember(member)
                  }}
                  commit={(next, updated, done) => {
                    if (!today && householdToday(home.zone) !== weeks[0].plans[member].dates[todayIndex])
                      throw new Error(
                        'The household date changed. Open Progress again to refresh the daily plan before saving.',
                      )
                    store(next, updated, done)
                  }}
                />
              </div>
            )}
            {page === 'Backups' && (
              <BackupView
                account={account}
                current={saved}
                today={today}
                restored={afterRestore}
                cloud={cloud}
              />
            )}
            {page === 'Household' && (
              <HouseholdView
                settings={saved.settings}
                configured={saved.configured}
                today={today}
                save={finishSetup}
                startMember={editMember}
                cancel={() => go(editMember ? 'Progress' : 'Today')}
                draft={saved.draft}
                manageAccess={cloud?.manageAccess}
                saveDraft={(draft) => {
                  store({ ...saved, draft }, dates, () => go('Today'))
                }}
              />
            )}
            {page === 'Schedule' && (
              <div hidden={!!builder}>
                <ScheduleView
                  rescue={(value, days) => {
                    const settings = withSchedule(saved.settings, value, days)
                    const next = weeks.slice()
                    next[weekIndex] = planWeek(
                      value,
                      days,
                      weeks[weekIndex].first,
                      weeks[weekIndex].boundaries,
                    )
                    setBuilder({ settings, dates: { todayIndex, weeks: next } })
                    window.scrollTo(0, 0)
                  }}
                  weeks={weeks}
                  weekIndex={weekIndex}
                  member={member}
                  select={setMember}
                  apply={(value, days) => {
                    const next = weeks.slice()
                    next[weekIndex] = planWeek(
                      value,
                      days,
                      weeks[weekIndex].first,
                      weeks[weekIndex].boundaries,
                    )
                    try {
                      store(
                        { ...saved, settings: withSchedule(saved.settings, value, days) },
                        { todayIndex, weeks: next },
                        () => showWeek(weekIndex),
                      )
                    } catch (e) {
                      setError(storageMessage(e))
                      window.scrollTo(0, 0)
                    }
                  }}
                  back={() => go('Today')}
                />
              </div>
            )}
            {prompt}
          </main>
          {page !== 'Household' && (
            <footer className="wrap">
              <span>
                {saved.configured ? home.name : 'Sample plan'} ·{' '}
                {cloud ? 'Cloud plan' : saved.revision ? 'Saved in this browser only' : 'Local preview'}
              </span>
              {saved.configured ? (
                <button onClick={setup}>
                  <UsersRound size={16} />
                  Edit household
                </button>
              ) : (
                <button
                  onClick={() => {
                    try {
                      const settings = { ...initialSettings, library: saved.settings.library }
                      const fresh = calendar(today ?? householdToday(), settings)
                      store({ ...saved, settings }, fresh, () => {
                        setMember('A')
                        choose(0, fresh.todayIndex)
                      })
                    } catch (e) {
                      setError(storageMessage(e))
                      window.scrollTo(0, 0)
                    }
                  }}
                >
                  <RotateCcw size={15} />
                  Reset sample
                </button>
              )}
            </footer>
          )}
        </PriceProvider>
      </Cookbook.Provider>
    </NamesContext.Provider>
  )
}
