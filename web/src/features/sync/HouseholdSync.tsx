import { useEffect, useMemo, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { Cloud as CloudIcon, CloudCheck, Monitor, RefreshCw, X } from 'lucide-react'
import { DialogsPaused, useModalDialog } from '../../components/useModalDialog'
import {
  readHistory,
  readCloud,
  writeCloud,
  SyncError,
  type Head,
  type Published,
} from '../../data/cloudRepository'
import { loadPlan, readCurrent, sample, type LocalPlan } from '../../data/localStorageRepository'
import { completeDraft, exportBackup } from '../../domain/backups/backup'
import { download, Summary } from '../backups/BackupView'
import { CloudMode, type Cloud } from './mode'
import type { MemberAccess } from '../auth/session'
import { cleanupWarning } from '../../data/cleanupWarning'
import { android, clearReminders } from '../../native/notifications'
import { cacheCopy, forgetCopy, frozenWeeks, readCopy, offlineKey } from '../../data/offline'
import { OfflineView } from '../history/SavedWeeks'
import { People } from './People'
import { inDemo } from '../auth/reviewMode'
import './sync.css'

const preference = (account: string) => 'meal-tally.sync.' + account
const time = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
function prefersCloud(account: string, hasPlan = false) {
  try {
    const choice = localStorage.getItem(preference(account))
    return choice
      ? choice === 'cloud'
      : hasPlan && localStorage.getItem('meal-tally.household.' + account) === null
  } catch {
    return hasPlan
  }
}
type Panel = 'options' | 'copy' | 'problem' | 'switch' | 'refresh' | 'people'
type PendingEdit = { plan: LocalPlan; restore: boolean }
function Dialog({ close, children, paused }: { close: () => void; children: ReactNode; paused: boolean }) {
  const ref = useModalDialog(paused)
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
  expires,
  children,
}: {
  account: string
  access?: MemberAccess
  expires?: number
  children: (cloud?: Cloud) => ReactNode
}) {
  const adult = access?.role === 'adult'
  const [profile, setProfile] = useState(access?.profile ?? undefined)
  const manageAccess = access?.role === 'owner' ? () => setPanel('people') : undefined
  const [boot, setBoot] = useState(() => adult || prefersCloud(account, access?.hasPlan))
  const [active, setActive] = useState<Published>()
  const [preview, setPreview] = useState<Head>()
  const [local, setLocal] = useState<LocalPlan>()
  const [panel, setPanel] = useState<Panel>()
  const [approved, setApproved] = useState(false)
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(false)
  const [trusted, setTrusted] = useState(() => !inDemo() && readCopy()?.account === account)
  // Android already has the app shell in the signed package. The opt-in
  // copy of the household still requires the same access and expiry checks.
  const [ready, setReady] = useState(android)
  const [cacheIssue, setCacheIssue] = useState<'remove' | 'save'>()
  useEffect(() => {
    let live = true
    if (!android && 'serviceWorker' in navigator)
      void navigator.serviceWorker.ready.then(() => {
        if (live) setReady(true)
      })
    const changed = (ev: StorageEvent) => {
      if (!inDemo() && (!ev.key || ev.key === offlineKey)) setTrusted(readCopy()?.account === account)
    }
    window.addEventListener('storage', changed)
    return () => {
      live = false
      window.removeEventListener('storage', changed)
    }
  }, [account])
  function discard() {
    const removed = inDemo() || forgetCopy(account)
    setTrusted(false)
    setCacheIssue(removed ? undefined : 'remove')
    return removed
  }
  function cache(enable: boolean) {
    if (!active || !expires) return
    try {
      setTrusted(cacheCopy(active, account, expires, profile ?? active.plan.settings.home.lead, enable))
      setCacheIssue(undefined)
    } catch {
      if (discard()) setCacheIssue('save')
    }
  }
  useEffect(() => {
    if (trusted && active) cache(false)
  }, [active, expires, profile])
  const viewer = useMemo(() => {
    if (!offline) return
    const copy = inDemo() ? undefined : readCopy()
    if (
      copy?.account === account &&
      copy.expires === expires &&
      (!active || (active.house === copy.house && copy.version >= active.version))
    )
      return copy
    if (active) {
      try {
        return {
          weeks: frozenWeeks(active),
          member: profile ?? active.plan.settings.home.lead,
          savedAt: active.savedAt!,
        }
      } catch {
        return
      }
    }
  }, [offline, active, profile, account, expires])
  const [newer, setNewer] = useState(false)
  const [busy, setBusy] = useState(false)
  // The first write may have committed despite a lost response. Keep that
  // version separately while the user revises the still-open editor.
  const [draft, setDraft] = useState<{ first: PendingEdit; latest?: PendingEdit }>()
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
    if (inDemo()) return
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
    const cached = inDemo() ? undefined : readCopy()
    if (!next || (cached && cached.house !== next.house)) discard()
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
  function markNewer() {
    setNewer(true)
    stale.current = true
  }
  function afterErasure(next: Published) {
    switchPlan(next)
    setError('A household member’s data was removed. We closed older drafts. Recheck groceries and make a new backup.')
  }
  async function checkDraftBase(base: Published) {
    const current = await readCloud(base)
    if (!current.plan) throw new SyncError('denied')
    if (current.plan.erasure !== base.plan.erasure) {
      afterErasure({ ...current, plan: current.plan })
      throw new SyncError('conflict')
    }
    if (current.version > base.version) markNewer()
    return { ...current, plan: current.plan }
  }
  function failed(e: unknown) {
    if (e instanceof SyncError && e.kind === 'offline') setOffline(true)
    if (e instanceof SyncError && e.kind === 'denied') {
      clearReminders()
      discard()
      setOffline(false)
      setActive(undefined)
      setPreview(undefined)
      setDraft(undefined)
      setPanel(undefined)
      setBoot(true)
    }
    if (e instanceof SyncError && e.kind === 'conflict') markNewer()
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
    if (adult || prefersCloud(account, access?.hasPlan)) void openCloud()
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
      if (base.plan?.erasure && source.erasure !== base.plan.erasure)
        throw Error('Choose a cloud backup made after the most recent account deletion.')
      if (source !== sample) readCurrent(source, account)
      const result = await writeCloud(base, source, false, false, true)
      switchPlan(result)
    })
  }

  // A poll never supersedes a write, an editor or a household switch.
  const refresh = useEffectEvent(async (watch?: AbortSignal) => {
    if (!active || lock.current || (!watch && reading.current) || document.hidden) return
    if (!navigator.onLine) {
      setOffline(true)
      return
    }
    const id = serial.current
    if (!watch) reading.current = true
    try {
      const next = await readCloud(active, watch)
      if (id !== serial.current || watch?.aborted) return
      setOffline(false)
      if (offline && draft && panel === 'problem')
        setError('Connection restored. Check the latest plan before trying your edit again.')
      if (next === active) return
      if (!next.plan) throw new SyncError('denied')
      // A household erasure invalidates even in-progress recovery drafts.
      if (next.plan.erasure !== active.plan.erasure) {
        afterErasure({ ...next, plan: next.plan })
        return
      }
      if (
        editing.current ||
        // A paused editor still holds unsaved changes during the reconnect read.
        document.querySelector('dialog,.basket-confirm') ||
        stale.current ||
        draft
      ) {
        markNewer()
        return
      }
      serial.current++
      setActive({ ...next, plan: next.plan })
    } catch (e) {
      if (id !== serial.current || watch?.aborted) return
      if (e instanceof SyncError && e.kind === 'offline') setOffline(true)
      else failed(e)
    } finally {
      if (!watch) reading.current = false
    }
  })
  useEffect(() => {
    if (!boot || !offline) return
    const retry = () => void openCloud()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [boot, offline])
  const connected = !!active
  const showOffline = offline && connected
  useEffect(() => {
    if (!connected) return
    const resume = () => void refresh()
    const stop = () => setOffline(true)
    const timer = window.setInterval(resume, offline || newer ? 10000 : 60000)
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
  }, [connected, offline, newer])
  // Events only trigger an authoritative read. Resume and periodic checks also
  // cover sleeping tabs, dropped connections and older deployments.
  useEffect(() => {
    if (!active || offline || newer || busy || draft) return
    let controller: AbortController | undefined
    let timer: number
    function listen() {
      window.clearTimeout(timer)
      controller?.abort()
      if (document.hidden) return
      const job = new AbortController()
      controller = job
      timer = window.setTimeout(async () => {
        await refresh(job.signal)
        if (!job.signal.aborted) listen()
      }, 1000)
    }
    listen()
    document.addEventListener('visibilitychange', listen)
    return () => {
      document.removeEventListener('visibilitychange', listen)
      window.clearTimeout(timer)
      controller?.abort()
    }
  }, [active, busy, offline, newer, draft])

  function save(next: LocalPlan, done: (plan: LocalPlan) => void, shoppingOnly = false, restore = false) {
    if (!active || lock.current) throw new Error('Wait for the current save to finish.')
    if (offline || !navigator.onLine) throw new Error('Your cloud plan is read-only until you reconnect.')
    const pending = { plan: next, restore }
    if (draft) {
      setDraft({ first: draft.first, latest: pending })
      setError('This edit was not sent to the cloud. Your earlier draft is still available.')
      setPanel('problem')
      return
    }
    void run(async () => {
      let result: Published
      try {
        if (stale.current) throw new SyncError('conflict')
        result = await writeCloud(active, next, shoppingOnly, adult, restore)
      } catch (e) {
        // A rejected multi-section edit and lost membership both return 403.
        // Only retain a draft if a fresh read confirms the same household.
        if (e instanceof SyncError && e.kind === 'denied') {
          try {
            await checkDraftBase(active)
          } catch {
            throw e
          }
          setDraft({ first: pending })
          setPanel('problem')
          setError(
            stale.current
              ? 'This edit needs the household owner. A newer version is available.'
              : 'This edit needs the household owner. Your access and saved plan are unchanged.',
          )
          return
        }
        if (e instanceof SyncError && e.kind === 'offline') setOffline(true)
        setDraft({ first: pending })
        setPanel('problem')
        throw e
      }
      setDraft(undefined)
      setActive(result)
      done(result.plan)
    })
  }
  async function saveDraft(earlier = false) {
    if (!active || !draft) return
    await run(async () => {
      const current = await checkDraftBase(active)
      const proposed = earlier ? draft.first : (draft.latest ?? draft.first)
      // A reviewed restore already contains its entire archive. Its revisions
      // belong to the imported household, independent of the current cloud plan.
      const plan = proposed.restore
        ? proposed.plan
        : completeDraft(proposed.plan, active.plan, current.plan, await readHistory(current))
      const file = await exportBackup(plan)
      if (!(await download(file.text, (earlier ? 'earlier-' : 'recovered-') + file.filename)))
        setError('Save cancelled. Your draft is still here.')
    })
  }
  function reconnect() {
    if (active) window.dispatchEvent(new Event('online'))
    else void openCloud()
  }
  const localScope = android ? 'app' : 'browser'
  const offlinePage = viewer ? (
    <OfflineView rows={viewer.weeks} member={viewer.member} savedAt={viewer.savedAt} retry={reconnect} />
  ) : null
  if (boot && offlinePage) return offlinePage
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
              {!adult && !inDemo() && (
                <button className="secondary" disabled={busy} onClick={() => switchPlan()}>
                  Open {localScope} copy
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
      {offline &&
        active &&
        (offlinePage ?? (
          <main className="wrap">
            <p role="alert">Offline · Saved weeks unavailable. Reconnect to reopen your plan.</p>
            <button className="primary" onClick={reconnect}>
              Reconnect
            </button>
          </main>
        ))}
      <div hidden={showOffline} inert={showOffline}>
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
                        : `This ${localScope} only`}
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
          <Dialog close={dismiss} paused={showOffline}>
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
                    {inDemo() ? 'Simulated sync. Your sample changes last for this visit only.' : 'Changes sync while Meal Tally is open. Reconnecting checks for the latest saved plan.'}
                  </p>
                  <p>
                    Saved {time(active.savedAt!)} · Version {active.version}
                  </p>
                  {expires && !inDemo() && (
                    <div className="offline-choice">
                      <label>
                        <input
                          type="checkbox"
                          checked={trusted}
                          disabled={cacheIssue === 'remove' || (!trusted && !ready)}
                          onChange={(e) => (e.target.checked ? cache(true) : discard())}
                        />{' '}
                        Keep a read-only copy on this device
                      </label>
                      <p>
                        {trusted
                          ? 'Ready offline. '
                          : ready
                            ? 'Use a trusted device. '
                            : `Waiting for offline support in this ${localScope}. `}
                        Anyone using this {localScope} offline can view the last three-week
                        plan, portions and shopping list until sign-out or session expiry. Access changes
                        take effect on reconnect.
                      </p>
                      {cacheIssue === 'save' && (
                        <p role="alert">
                          Couldn’t save an offline copy. Check {localScope} storage and try again.
                        </p>
                      )}
                      {cacheIssue === 'remove' && (
                        <>
                          <p role="alert">{cleanupWarning(android, true)}</p>
                          <button className="secondary" onClick={discard}>Retry offline cleanup</button>
                        </>
                      )}
                    </div>
                  )}
                  <button className="primary" disabled={busy} onClick={() => setPanel('refresh')}>
                    <RefreshCw size={17} /> Refresh plan
                  </button>
                  {manageAccess && (
                    <button className="secondary" disabled={busy} onClick={manageAccess}>
                      Household access
                    </button>
                  )}
                  {!adult && !inDemo() && (
                    <button className="secondary" disabled={busy} onClick={() => setPanel('switch')}>
                      Switch to {localScope} copy
                    </button>
                  )}
                </>
              ) : (
                <>
                  <h2>One plan across devices</h2>
                  <p>
                    Keep meals, schedules, grocery checks and saved prices together. Your current
                    {' '}{localScope} copy stays separate.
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
                          Review {localScope} plan
                        </button>
                      )}
                      <p className="sync-foot">
                        For a plan from another device or browser, open the cloud plan and choose Backups
                        to review a file.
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
                  Copy this {localScope}’s saved plan to Supabase, including profiles, measurements, budgets,
                  product matches, progress and drafts. Anyone using the account can see them.
                </p>
                <label className="backup-confirm">
                  <input
                    type="checkbox"
                    checked={approved}
                    onChange={(e) => setApproved(e.target.checked)}
                  />
                  {preview.plan
                    ? 'Replace the cloud plan and its history on all connected devices. This cannot be undone.'
                    : `Upload my saved household. Keep the original ${localScope} copy.`}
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
                <h2>Open this {localScope}’s plan?</h2>
                <p>
                  The cloud plan stays on Supabase. This device will use its separate {localScope} copy or a
                  fresh sample. Unsaved edits will be lost.
                </p>
                <button className="primary" onClick={() => switchPlan()}>
                  Use {localScope} copy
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
                  <>
                    <p>
                      Your draft includes your latest submitted edit and saved weeks.
                      {draft.latest &&
                        ' You can also download the first edit you tried to save as a separate file.'}{' '}
                      Restoring a file replaces other recent changes. Keep it private.
                    </p>
                    <button className="secondary" disabled={busy} onClick={() => void saveDraft()}>
                      Download my draft
                    </button>
                    {draft.latest && (
                      <button className="secondary" disabled={busy} onClick={() => void saveDraft(true)}>
                        Download earlier draft
                      </button>
                    )}
                    {!newer && (
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => {
                          setDraft(undefined)
                          dismiss()
                        }}
                      >
                        Discard draft and keep editing
                      </button>
                    )}
                  </>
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
        <DialogsPaused.Provider value={showOffline || !!panel}>
          <div key={reset} className="sync-content" inert={busy && connected}>
            {children(
              active
                ? {
                    history: async () => {
                      try {
                        return await readHistory(active)
                      } catch (e) {
                        if (e instanceof SyncError && e.kind === 'denied') failed(e)
                        throw e
                      }
                    },
                    plan: active.plan,
                    house: active.house,
                    expires,
                    stale: newer,
                    save,
                    editing: setEditing,
                    adult,
                    profile,
                    manageAccess,
                  }
                : undefined,
            )}
          </div>
        </DialogsPaused.Provider>
      </div>
    </CloudMode.Provider>
  )
}
