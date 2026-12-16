import { useCloudMode } from '../sync/mode'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, ShoppingBasket, CookingPot } from 'lucide-react'
import { dateRange, type PlannedWeek } from '../../app/calendar'
import { type Change } from '../../app/kitchen'
import { Purchases } from './Actions'
import { type LocalPlan, storageMessage } from '../../data/localStorageRepository'
import { GroceryList } from './GroceryList'
import { PrepSheet } from './PrepSheet'
import './kitchen.css'

export type KitchenPage = 'Groceries' | 'Prep'
type Props = {
  page: KitchenPage
  data: PlannedWeek
  saved: LocalPlan
  index: number
  changeWeek: (i: number) => void
  navigate: (next: KitchenPage) => void
  saveChecks: (checks: LocalPlan['shopping'], singleItem: boolean) => void
  applyBags: (week: PlannedWeek) => void
}
export function Kitchen({ page, data, saved, index, changeWeek, navigate, saveChecks, applyBags }: Props) {
  const cloud = useCloudMode()
  const shopping = page === 'Groceries'
  const dates = dateRange(data.plans[data.week.lead].dates)
  const home = saved.settings.home
  const revision = saved.revision ? 'Revision ' + saved.revision : 'Sample'
  return (
    <>
      <div className="kitchen-header">
        <div>
          <div className="kicker">{dates}</div>
          <h1>{shopping ? 'Grocery list' : 'Meal prep'}</h1>
          <div className="kitchen-meta">
            {saved.configured ? home.name : 'Sample household'} · {revision} ·{' '}
            {cloud ? 'Cloud plan' : 'Local only'}
          </div>
        </div>
        <div className="kitchen-period" role="group" aria-label="Kitchen week">
          {['This week', 'Next week', 'In 2 weeks'].map((label, i) => (
            <button type="button" key={label} aria-pressed={index === i} onClick={() => changeWeek(i)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {shopping ? (
        <GroceryList
          data={data}
          home={home}
          shopping={saved.shopping}
          saveChecks={saveChecks}
          heading={dates + ' · ' + revision}
        />
      ) : (
        <PrepSheet
          data={data}
          home={home}
          applyBags={applyBags}
          shopping={saved.shopping}
          pricing={saved.pricing}
        />
      )}
      <div className="kitchen-link kitchen-screen">
        {shopping ? (
          <button onClick={() => navigate('Prep')}>
            <CookingPot size={20} />
            Open prep sheet <ArrowRight size={17} />
          </button>
        ) : (
          <button onClick={() => navigate('Groceries')}>
            <ArrowLeft size={17} />
            Open grocery list <ShoppingBasket size={20} />
          </button>
        )}
      </div>
    </>
  )
}

export type Pending = { changes: Change[]; commit: () => void }
export function RecheckDialog({ pending, cancel }: { pending: Pending; cancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const el = ref.current!
    if (el.showModal) el.showModal()
    else el.setAttribute('open', '')
    return () => el.close?.()
  }, [])
  return (
    <dialog ref={ref} className="recheck-dialog" aria-labelledby="recheck-heading" onCancel={cancel}>
      <div className="kicker">Shopping update</div>
      <h2 id="recheck-heading">Review checked items</h2>
      <p className="muted">
        The plan changes these purchases. Items still on the list will be unchecked so you can verify them.
        Other checks stay in place.
      </p>
      {[...new Set(pending.changes.map((c) => c.start))].map((start) => (
        <section key={start}>
          <h3>Week of {start}</h3>
          <Purchases changes={pending.changes.filter((c) => c.start === start)} />
        </section>
      ))}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      <div className="recheck-actions">
        <button className="k-button" onClick={cancel}>
          Cancel
        </button>
        <button
          className="k-button solid"
          onClick={() => {
            try {
              pending.commit()
              cancel()
            } catch (e) {
              setError(storageMessage(e))
            }
          }}
        >
          Save and update list
        </button>
      </div>
    </dialog>
  )
}
