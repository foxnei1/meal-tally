import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { Cloud as CloudIcon, CloudCheck, Monitor, RefreshCw, X } from 'lucide-react'
import { readCloud, writeCloud, SyncError, type Head, type Published } from '../../data/cloudRepository'
import { loadPlan, readCurrent, sample, type LocalPlan } from '../../data/localStorageRepository'
import { exportBackup } from '../../domain/backups/backup'
import { download, Summary } from '../backups/BackupView'
import { CloudMode, type Cloud } from './mode'
import type { MemberAccess } from '../auth/session'
import { People } from './People'
import './sync.css'

const preference = (account: string) => 'meal-tally.sync.' + account
const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
function prefersCloud(account: string) {
  try {
    return localStorage.getItem(preference(account)) === 'cloud'
  } catch {
    return false
  }
}
type Panel = 'options' | 'copy' | 'problem' | 'switch' | 'refresh' | 'people'
function Dialog({ close, children }: { close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (el.showModal) el.showModal()
    else el.setAttribute('open', '')
    return () => el.close?.()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sync-dialog"
      aria-label="Household sync"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <div className="sync-title">
        <CloudIcon size={20} /> Household sync{' '}
        <button aria-label="Close sync" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function HouseholdSync({
  account,
  access,
  children,
}: {
  account: string
  access?: MemberAccess
  children: (cloud?: Cloud) => ReactNode
}) {
  const adult = access?.role === 'adult'
  const [profile, setProfile] = useState(access?.profile ?? undefined)
  const manageAccess = access?.role === 'owner' ? () => setPanel('people') : undefined
  const [boot, setBoot] = useState(() => adult || prefersCloud(account))
  const [active, setActive] = useState<Published>()
  const [preview, setPreview] = useState<Head>()
  const [local, setLocal] = useState<LocalPlan>()
  const [panel, setPanel] = useState<Panel>()
  const [approved, setApproved] = useState(false)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [newer, setNewer] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<LocalPlan>()
  const [reset, setReset] = useState(0)
  const editing = useRef(false)
  const lock = useRef(false)
  const serial = useRef(0)
  const reading = useRef(false)
  const stale = useRef(false)
  const setEditing = (value: boolean) => {
    editing.current = value
  }

  function remember(cloud: boolean) {
    try {
      localStorage.setItem(preference(account), cloud ? 'cloud' : 'browser')
    } catch {
      /* Memory only in restricted browsers. */
    }
  }
  function dismiss() {
    if (lock.current) return
    setPanel(undefined)
    setPreview(undefined)
    setApproved(false)
    setLocal(undefined)
    setError('')
  }
  function switchPlan(next?: Published) {
    serial.current++
    remember(!!next)
    setActive(next)
    setBoot(false)
    setOffline(false)
    setNewer(false)
    stale.current = false
    setDraft(undefined)
    setReset((n) => n + 1)
    setPanel(undefined)
    setApproved(false)
    setLocal(undefined)
    setPreview(undefined)
    setError('')
    window.scrollTo(0, 0)
  }
  function failed(e: unknown) {
    if (e instanceof SyncError && e.kind === 'denied') {
      setActive(undefined)
      setPreview(undefined)
      setDraft(undefined)
      setPanel(undefined)
      setBoot(true)
    }
    if (e instanceof SyncError && e.kind === 'conflict') {
      setNewer(true)
      stale.current = true
    }
    setError(
      e instanceof SyncError
        ? e.message
        : 'Couldn’t verify this plan. Check the latest saved version before continuing.',
    )
  }
  async function run(task: () => Promise<void>) {
    if (lock.current) return
    const id = ++serial.current
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      if (id === serial.current) failed(e)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function openCloud() {
    await run(async () => {
      const next = await readCloud()
      if (!next.plan) throw new SyncError('invalid')
      switchPlan({ ...next, plan: next.plan })
    })
  }
  useEffect(() => {
    if (adult || prefersCloud(account)) void openCloud()
    // This component is keyed by login. Subsequent switches are explicit.
  }, [account, adult])
  function options() {
    setPanel('options')
    setPreview(undefined)
    setApproved(false)
    if (active) return
    try {
      setLocal(loadPlan(account))
    } catch {
      setLocal(undefined)
    }
    void run(async () => setPreview(await readCloud()))
  }
  function start(base: Head, source: LocalPlan) {
    void run(async () => {
      if (source !== sample) readCurrent(source, account)
      const result = await writeCloud(base, source)
      switchPlan(result)
    })
  }

  // A poll never supersedes a write, an editor or a household switch.
  const refresh = useEffectEvent(async () => {
    if (!active || lock.current || reading.current || document.hidden) return
    if (!navigator.onLine) {
      setOffline(true)
      return
    }
    const id = serial.current
    reading.current = true
    try {
      const next = await readCloud(active)
      if (id !== serial.current) return
      setOffline(false)
      if (next === active) return
      if (!next.plan) throw new SyncError('denied')
      if (
        editing.current ||
        document.querySelector('dialog[open],.price-modal,.basket-confirm') ||
        stale.current ||
        draft
      ) {
        setNewer(true)
        stale.current = true
        return
      }
      setActive({ ...next, plan: next.plan })
    } catch (e) {
      if (id !== serial.current) return
      if (e instanceof SyncError && e.kind === 'offline') setOffline(true)
      else failed(e)
    } finally {
      reading.current = false
    }
  })
  const connected = !!active
  useEffect(() => {
    if (!connected) return
    const resume = () => void refresh()
    const stop = () => setOffline(true)
    const timer = window.setInterval(resume, 10000)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('focus', resume)
    window.addEventListener('online', resume)
    window.addEventListener('offline', stop)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('focus', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', stop)
    }
  }, [connected])

  function save(next: LocalPlan, done: (plan: LocalPlan) => void, shoppingOnly = false) {
    if (!active || lock.current) throw new Error('Wait for the current save to finish.')
    if (offline || !navigator.onLine) throw new Error('Your cloud plan is read-only until you reconnect.')
    void run(async () => {
      let result: Published
      try {
        if (stale.current) throw new SyncError('conflict')
        result = await writeCloud(active, next, shoppingOnly, adult)
      } catch (e) {
        if (e instanceof SyncError && e.kind === 'offline') setOffline(true)
        setDraft(next)
        setPanel('problem')
        throw e
      }
      setDraft(undefined)
      setActive(result)
      done(result.plan)
    })
  }
  async function saveDraft() {
    if (!active || !draft) return
    try {
      const file = await exportBackup({
        ...draft,
        revision: Math.max(active.plan.revision, draft.revision) + 1,
      })
      download(file.text, 'unsaved-' + file.filename)
    } catch {
      setError('Couldn’t download the draft. Keep this window open.')
    }
  }
  if (boot)
    return (
      <main className="wrap sync-loading">
        <section className="panel">
          {error ? (
            <>
              <h2>Cloud plan unavailable</h2>
              <p role="alert">{error}</p>
              <button className="primary" disabled={busy} onClick={() => void openCloud()}>
                Try again
              </button>
              {!adult && (
                <button className="secondary" disabled={busy} onClick={() => switchPlan()}>
                  Open browser copy
                </button>
              )}
            </>
          ) : (
            <p role="status">Opening your cloud plan…</p>
          )}
        </section>
      </main>
    )
  return (
    <CloudMode.Provider value={connected}>
      <div className={'sync-strip' + (offline || newer || draft ? ' attention' : '')}>
        <div className="wrap">
          {active ? <CloudCheck size={17} /> : <Monitor size={17} />}
          <span role="status">
            {busy && active
              ? 'Syncing…'
              : offline
                ? 'Offline · Read only'
                : newer
                  ? 'Newer plan available'
                  : draft
                    ? 'Unconfirmed edit'
                    : active
                      ? 'Synced · ' + time(active.savedAt!)
                      : 'This browser only'}
          </span>
          {active && (newer || draft) && (
            <button disabled={busy} onClick={() => setPanel('refresh')}>
              Review
            </button>
          )}
          <button disabled={busy} onClick={options}>
            {active ? 'Sync settings' : 'Sync devices'}
          </button>
        </div>
        {error && !panel && (
          <p className="wrap" role="alert">
            {error}
          </p>
        )}
      </div>
      {panel && (
        <Dialog close={dismiss}>
          {error && (
            <p role="alert" className="notice">
              {error}
            </p>
          )}
          {panel === 'people' && active && manageAccess && (
            <People home={active.plan.settings.home} linked={setProfile} />
          )}
          {panel === 'options' &&
            (active ? (
              <>
                <h2>{active.plan.configured ? active.plan.settings.home.name : 'Sample plan'}</h2>
                <p>
                  Changes sync across the household. Keep Meal Tally open to see updates about every ten
                  seconds.
                </p>
                <p>
                  Saved {time(active.savedAt!)} · Version {active.version}
                </p>
                <button className="primary" disabled={busy} onClick={() => setPanel('refresh')}>
                  <RefreshCw size={17} /> Refresh plan
                </button>
                {manageAccess && (
                  <button className="secondary" disabled={busy} onClick={manageAccess}>
                    Household access
                  </button>
                )}
                {!adult && (
                  <button className="secondary" disabled={busy} onClick={() => setPanel('switch')}>
                    Switch to browser copy
                  </button>
                )}
              </>
            ) : (
              <>
                <h2>One plan across devices</h2>
                <p>
                  Keep meals, schedules, grocery checks and saved prices together. Your current browser copy
                  stays separate.
                </p>
                {busy && <p role="status">Checking for a cloud plan…</p>}
                {preview && (
                  <>
                    {preview.plan ? (
                      <div className="sync-preview">
                        <strong>
                          {preview.plan.configured ? preview.plan.settings.home.name : 'Sample plan'}
                        </strong>
                        <p>Cloud plan · Saved {time(preview.savedAt!)}</p>
                      </div>
                    ) : (
                      <p>
                        Start with a fresh sample to try sync without uploading any of your saved details.
                      </p>
                    )}
                    <p>
                      Once connected, changes including measurements, health logs and drafts are saved to
                      Supabase and visible on signed-in devices.
                    </p>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => (preview.plan ? void openCloud() : start(preview, sample))}
                    >
                      {preview.plan ? 'Open cloud plan' : 'Start with sample'}
                    </button>
                    {!!local?.revision && (
                      <button className="secondary" disabled={busy} onClick={() => setPanel('copy')}>
                        Review browser plan
                      </button>
                    )}
                    <p className="sync-foot">
                      For a plan from another browser, open the cloud plan and choose Backups to review a
                      file.
                    </p>
                  </>
                )}
                {error && (
                  <button className="secondary" disabled={busy} onClick={options}>
                    Check again
                  </button>
                )}
              </>
            ))}
          {panel === 'copy' && local && preview && (
            <>
              <div className="sync-preview">
                <Summary plan={local} />
              </div>
              <p>
                Copy this browser’s saved plan to Supabase, including profiles, measurements, budgets,
                product matches, progress and drafts. Anyone using the account can see them.
              </p>
              <label className="backup-confirm">
                <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
                {preview.plan
                  ? 'Replace the cloud plan and its history on all connected devices. This cannot be undone.'
                  : 'Upload my saved household. Keep the original browser copy.'}
              </label>
              <button
                className="primary"
                disabled={busy || !approved || !!error}
                onClick={() => start(preview, local)}
              >
                {preview.plan ? 'Replace cloud plan' : 'Copy to cloud'}
              </button>
              <button className="secondary" disabled={busy} onClick={options}>
                Back
              </button>
            </>
          )}
          {panel === 'switch' && (
            <>
              <h2>Open this browser’s plan?</h2>
              <p>
                The cloud plan stays on Supabase. This device will use its separate browser copy or a fresh
                sample. Unsaved edits will be lost.
              </p>
              <button className="primary" onClick={() => switchPlan()}>
                Use browser copy
              </button>
            </>
          )}
          {(panel === 'problem' || panel === 'refresh') && (
            <>
              <h2>{draft ? 'Keep a copy of your edit?' : 'Refresh cloud plan?'}</h2>
              <p>
                Loading the latest version will close open editors and discard unsaved changes on this
                device.
              </p>
              {draft && (
                <button className="secondary" disabled={busy} onClick={() => void saveDraft()}>
                  Download my draft
                </button>
              )}
              <button className="primary" disabled={busy} onClick={() => void openCloud()}>
                Load latest plan
              </button>
            </>
          )}
          <button className="sync-cancel" disabled={busy} onClick={dismiss}>
            {panel === 'problem' ? 'Keep editing' : panel === 'people' ? 'Done' : 'Cancel'}
          </button>
        </Dialog>
      )}
      <div key={reset} className="sync-content" inert={busy && connected}>
        {children(
          active
            ? { plan: active.plan, save, editing: setEditing, adult, profile, manageAccess }
            : undefined,
        )}
      </div>
    </CloudMode.Provider>
  )
}
