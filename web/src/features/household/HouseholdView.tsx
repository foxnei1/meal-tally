import { useCloudMode } from '../sync/mode'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Home as House,
  Monitor,
  ShieldCheck,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { calendar, householdToday, originalMenu, type Settings, type Calendar } from '../../app/calendar'
import { dinerError, namesOf, profilePreview, validateHome, zones, type Home } from '../../app/household'
import { matchMenus } from '../../app/matches'
import { Roster, DinerForm } from './Family'
import { storageMessage, type LocalPlan } from '../../data/localStorageRepository'
import { Field, Select } from './Fields'
import { ProfileForm } from './ProfileForm'
import { Review } from './Review'
import './household.css'

const zoneOptions = Object.fromEntries(zones.map((z) => [z, z.replaceAll('_', ' ')]))

function HomeForm({ home, change }: { home: Home; change: (value: Home) => void }) {
  const cloud = useCloudMode()
  const update = (patch: Partial<Home>) => change({ ...home, ...patch })
  const names = namesOf(home)
  return (
    <>
      <p className="muted">Plan around one table, with individual portions and eating times.</p>
      <div className="fields">
        <Field label="Household name" text value={home.name} onChange={(name) => update({ name })} />
        <Select
          label="Time zone"
          value={home.zone}
          options={zoneOptions}
          onChange={(zone) => update({ zone })}
        />
      </div>
      <section className="form-block">
        <h3>Sharing meals</h3>
        <p className="muted">
          The menu lead follows the household menu, even when other adults have separate plans. Family
          servings always follow the household menu.
        </p>
        <div className="fields">
          <Select
            label="Menu lead"
            value={home.lead}
            options={names}
            onChange={(lead) => update({ lead })}
          />
          {Object.keys(names).length > 1 && (
            <Select
              label="Shared meals"
              value={home.sharing}
              options={{
                household: 'All meals',
                dinner_only: 'Dinner only',
                independent: 'Separate menus',
              }}
              onChange={(sharing) => update({ sharing })}
            />
          )}
          {Object.keys(names).length > 1 && home.sharing !== 'household' && (
            <Select
              label="Other adults’ own meals"
              value={String(home.offset)}
              options={{ '0': 'Same rotation', '1': 'One week ahead', '2': 'Two weeks ahead' }}
              onChange={(offset) => update({ offset: Number(offset) as Home['offset'] })}
            />
          )}
          <Select
            label="Prep bags"
            value={home.bagging}
            options={{ shared_dinner: 'Combine matching dinners', individual: 'Individual portions' }}
            onChange={(bagging) => update({ bagging })}
          />
        </div>
      </section>
      <div className="local-note">
        <Monitor size={21} />
        <div>
          <strong>{cloud ? 'Synced across devices' : 'Saved only in this browser'}</strong>
          <p>
            {cloud
              ? 'All signed-in devices with access to this household can see measurements, goals, plans, weigh-ins and intake. Switching adults doesn’t hide this information.'
              : 'Anyone using this browser profile can see all household measurements, goals, plans, weigh-ins and intake. Switching adults doesn’t hide this information. Clearing site data removes this browser’s copy. Download a file from Backups to keep a separate copy.'}
          </p>
        </div>
      </div>
    </>
  )
}

export function HouseholdView({
  settings,
  configured,
  today,
  save,
  cancel,
  saveDraft,
  draft,
  startMember,
  manageAccess,
}: {
  manageAccess?: () => void
  startMember?: string
  draft?: LocalPlan['draft']
  saveDraft?: (value: LocalPlan['draft']) => void
  settings: Settings
  configured: boolean
  today?: string
  save: (settings: Settings, dates: Calendar) => void
  cancel?: () => void
}) {
  const [home, setHome] = useState(draft?.home ?? settings.home)
  const [step, setStep] = useState(() =>
    startMember ? Object.keys(home.profiles).indexOf(startMember) + 1 : 0,
  )
  const [error, setError] = useState('')
  const [clear, setClear] = useState(false)
  const [clearSwaps, setClearSwaps] = useState(false)
  const [resetMenu, setResetMenu] = useState(false)
  const [review, setReview] = useState<{ settings: Settings; dates: Calendar; attempted: boolean }>()
  const people = { ...home.profiles, ...home.family }
  const ids = Object.keys(people)
  const id = ids[step - 1]
  const diner = home.family[id]
  const labels = ['Basics', ...ids.map((key) => people[key].name || 'Unnamed'), 'Review']
  const last = labels.length - 1
  const hasExceptions =
    Object.keys(settings.exceptions).length > 0 || Object.keys(settings.baggingByWeek ?? {}).length > 0
  const currentMenu = draft?.menu ?? settings.menu
  const hasMatches = currentMenu.some((choice, i) => choice !== i)
  const profile = id && home.profiles[id]
  function move(target: number) {
    setError('')
    setStep(target)

    window.scrollTo(0, 0)
  }
  function prepare(find = false) {
    try {
      const valid = validateHome(home)
      const candidate: Settings = {
        home: valid,
        swaps: clearSwaps
          ? []
          : settings.swaps?.filter(
              (item) => item.source === 'household' || Object.hasOwn(valid.profiles, item.source),
            ),
        baggingByWeek: clear ? {} : settings.baggingByWeek,
        exceptions: clear
          ? {}
          : Object.fromEntries(
              Object.entries(settings.exceptions)
                .map(([date, entries]) => [
                  date,
                  Object.fromEntries(
                    Object.entries(entries).filter(([key]) => Object.hasOwn(valid.profiles, key)),
                  ),
                ])
                .filter(([, entries]) => Object.keys(entries).length),
            ),
        menu: resetMenu ? originalMenu : currentMenu,
      }
      const now = today ?? householdToday(home.zone)
      let dates = calendar(now, candidate)
      if (find) {
        candidate.menu = matchMenus(candidate, dates)
        dates = calendar(now, candidate)
      }
      setReview({ settings: candidate, dates, attempted: find })
      move(last)
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  function advance() {
    if (step === 0 && !home.name.trim()) {
      setError('Enter a household name.')
      return
    }
    if (profile && profilePreview(profile).error) return
    if (diner && dinerError(diner)) return
    if (step === last - 1) prepare()
    else move(step + 1)
  }
  return (
    <div className="household-setup">
      <div className="page-title setup-title">
        <div>
          <div className="kicker">Household settings</div>
          <h1>{configured ? 'Your household' : 'Set up your household'}</h1>
        </div>
        {cancel && (
          <button className="secondary" onClick={cancel}>
            {configured ? 'Cancel' : 'Back to sample'}
          </button>
        )}
      </div>
      <div className="setup-layout">
        <aside className="setup-rail panel">
          <div className="setup-photo">
            <img src="/cove/greek.webp" alt="" />
            <span>
              <UsersRound size={17} />
              {ids.length} {ids.length === 1 ? 'person' : 'people'}
            </span>
          </div>
          <div className="steps" role="group" aria-label="Setup steps">
            {labels.map((label, i) => {
              const Icon =
                i === 0 ? House : i === last ? ShieldCheck : i < step && review ? Check : UserRound
              return (
                <button
                  key={i}
                  type="button"
                  aria-current={i === step ? 'step' : undefined}
                  onClick={() => (i === last ? prepare() : move(i))}
                >
                  <span>
                    <Icon size={19} />
                  </span>
                  <strong>{label}</strong>
                </button>
              )
            })}
          </div>
        </aside>
        <section className="panel setup-panel">
          <div className="kicker">
            Step {step + 1} of {labels.length}
          </div>
          <h2>
            {step === 0
              ? 'How you plan together'
              : step === last
                ? 'Review your plan'
                : diner
                  ? diner.kind === 'child'
                    ? 'Child serving'
                    : 'Family adult'
                  : 'Adult plan'}
          </h2>
          {step === 0 && (
            <>
              {draft && (
                <div className="local-note">
                  <div>
                    <strong>Resuming a saved draft</strong>
                    <p>Your active plan stays in place until you save the household.</p>
                    <button
                      className="secondary"
                      onClick={() => {
                        try {
                          saveDraft?.(undefined)
                        } catch (e) {
                          setError(storageMessage(e))
                        }
                      }}
                    >
                      Discard draft
                    </button>
                  </div>
                </div>
              )}
              {manageAccess && (
                <button type="button" className="secondary" onClick={manageAccess}>
                  <UsersRound size={17} /> Household access
                </button>
              )}
              <HomeForm home={home} change={setHome} />
              <Roster home={home} change={setHome} open={(key) => move(ids.indexOf(key) + 1)} />
              {hasExceptions && (
                <label className="reset-option">
                  <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} />
                  Replace weekly exceptions with the usual schedules and prep bag settings
                </label>
              )}
              {!!settings.swaps?.length && (
                <label className="reset-option">
                  <input
                    type="checkbox"
                    checked={clearSwaps}
                    onChange={(e) => setClearSwaps(e.target.checked)}
                  />
                  Remove dated meal swaps and use the rotation. Menu matching otherwise keeps your swaps.
                </label>
              )}
              {hasMatches && (
                <label className="reset-option">
                  <input
                    type="checkbox"
                    checked={resetMenu}
                    onChange={(e) => setResetMenu(e.target.checked)}
                  />
                  Start with the original three menus again
                </label>
              )}
            </>
          )}
          {profile && (
            <ProfileForm
              key={id}
              profile={profile}
              change={(p) => setHome({ ...home, profiles: { ...home.profiles, [id]: p } })}
            />
          )}
          {diner && (
            <DinerForm
              key={id}
              value={diner}
              change={(d) => setHome({ ...home, family: { ...home.family, [id]: d } })}
            />
          )}
          {step === last && review && (
            <Review
              {...review}
              find={() => prepare(true)}
              saveDraft={
                saveDraft
                  ? () => {
                      try {
                        saveDraft({ home: review.settings.home, menu: review.settings.menu })
                      } catch (e) {
                        setError(storageMessage(e))
                      }
                    }
                  : undefined
              }
              save={() => {
                try {
                  save(review.settings, review.dates)
                } catch (e) {
                  setError(storageMessage(e))
                }
              }}
            />
          )}
          {error && (
            <p role="alert" className="notice">
              {error}
            </p>
          )}
          <div className="setup-actions">
            {step > 0 && (
              <button type="button" className="secondary" onClick={() => move(step - 1)}>
                <ArrowLeft size={17} />
                Back
              </button>
            )}
            {step < last && (
              <button
                type="button"
                className="primary"
                onClick={advance}
                disabled={
                  (!!profile && !!profilePreview(profile).error) || (!!diner && !!dinerError(diner))
                }
              >
                {step === last - 1 ? 'Review plan' : 'Continue'} <ArrowRight size={18} />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
