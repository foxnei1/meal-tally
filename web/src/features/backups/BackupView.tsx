import type { Cloud } from '../sync/mode'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileCheck2,
  FileUp,
  LockKeyhole,
  RotateCcw,
} from 'lucide-react'
import { dateRange, householdToday, type Calendar } from '../../app/calendar'
import { namesOf } from '../../app/household'
import { exportBackup, fileLimit, previewBackup, type BackupPreview } from '../../domain/backups/backup'
import {
  readCurrent,
  replacePlan,
  storageMessage,
  UnreadablePlan,
  type LocalPlan,
} from '../../data/localStorageRepository'
import { reviewMessages } from '../planner/review'
import './backups.css'

type Props = {
  cloud?: Cloud
  account?: string
  current: LocalPlan | UnreadablePlan
  today?: string
  restored: (saved: LocalPlan, dates: Calendar) => void
}

export function download(text: string, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  link.href = url
  link.download = filename
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Couldn’t read this file. Try selecting it again.'))
    reader.readAsText(file)
  })
}

export function Summary({ plan }: { plan: LocalPlan }) {
  const { settings: s } = plan,
    h = s.home
  const names = [...Object.values(h.profiles), ...Object.values(h.family)].map((p) => p.name)
  const entries = Object.values(plan.journals).flatMap((log) => Object.values(log))
  const checks = Object.values(plan.shopping).reduce((n, week) => n + Object.keys(week).length, 0)
  const weeks = new Set([...Object.keys(s.exceptions), ...Object.keys(s.baggingByWeek ?? {})])
  return (
    <>
      <h2>{plan.configured ? h.name : 'Sample plan'}</h2>
      <p className="muted">{names.join(' · ')}</p>
      <dl className="backup-counts">
        <div>
          <dt>People</dt>
          <dd>{names.length}</dd>
        </div>
        <div>
          <dt>Meal swaps</dt>
          <dd>{s.swaps?.length ?? 0}</dd>
        </div>
        <div>
          <dt>Weigh-ins</dt>
          <dd>{entries.filter((e) => e.weightLb !== null).length}</dd>
        </div>
        <div>
          <dt>Intake logs</dt>
          <dd>{entries.filter((e) => e.intake.status !== 'untracked').length}</dd>
        </div>
        <div>
          <dt>Grocery checks</dt>
          <dd>{checks}</dd>
        </div>
        <div>
          <dt>Saved week versions</dt>
          <dd>{plan.history?.length ?? 0}</dd>
        </div>
        <div>
          <dt>Edited weeks</dt>
          <dd>{weeks.size}</dd>
        </div>
      </dl>
      <p className="backup-caption">
        {h.zone.replaceAll('_', ' ')} · {plan.draft ? 'Includes setup draft' : 'No setup draft'}
      </p>
    </>
  )
}

function Review({
  cloud,
  preview,
  restore,
  cancel,
}: {
  cloud?: Cloud
  preview: BackupPreview
  restore: () => void
  cancel: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const heading = useRef<HTMLDivElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  const { plan, dates } = preview
  const warnings = dates.weeks.flatMap((week) => reviewMessages(week.plans, namesOf(plan.settings.home)))
  const days = dates.weeks.flatMap((w) => w.plans[plan.settings.home.lead].dates)
  return (
    <>
      <div className="backup-eyebrow" ref={heading} tabIndex={-1}>
        <FileCheck2 size={21} />
        Restore preview
      </div>
      <Summary plan={plan} />
      <p className="muted">
        Created{' '}
        {new Date(preview.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      <p className="backup-ok">
        <CheckCircle2 size={17} />
        File verified · Plan checked for {dateRange(days)}
      </p>
      {warnings.map((text, i) => (
        <p key={i} className="notice">
          {text}
        </p>
      ))}
      <label className="backup-confirm">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
        <span>
          Replace the entire household {cloud ? 'on all connected devices' : 'in this browser'}, including
          history, grocery checks and drafts. This cannot be undone.
        </span>
      </label>
      <div className="backup-actions">
        <button className="secondary" onClick={cancel}>
          Cancel
        </button>
        <button className="primary" disabled={!confirm} onClick={restore}>
          Replace household <ArrowRight size={18} />
        </button>
      </div>
    </>
  )
}

export function BackupView({ current, today, restored, account, cloud }: Props) {
  const [preview, setPreview] = useState<BackupPreview>()
  const [busy, setBusy] = useState<'read' | 'write'>()
  const [error, setError] = useState('')
  const [exportError, setExportError] = useState('')
  const [filename, setFilename] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const recovery = current instanceof UnreadablePlan
  async function saveFile() {
    setFilename('')
    setExportError('')
    setBusy('write')
    try {
      const file = recovery
        ? { text: current.original, filename: 'meal-tally-unreadable.json' }
        : await exportBackup(
            cloud ? { ...cloud.plan, history: await cloud.history() } : readCurrent(current, account),
          )
      download(file.text, file.filename)
      setFilename(file.filename)
    } catch (e) {
      setExportError(storageMessage(e))
    } finally {
      setBusy(undefined)
    }
  }
  async function open(file: File) {
    if (busy) return
    setBusy('read')
    setPreview(undefined)
    setError('')
    try {
      if (file.size > fileLimit) throw new Error('Choose a backup no larger than 16 MB.')
      const incoming = await previewBackup(await readFile(file), today)
      setPreview(incoming)
      if (!recovery) window.scrollTo(0, 0)
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'Error'
          ? e.message
          : 'Couldn’t verify this file. Choose a Meal Tally backup.',
      )
    } finally {
      setBusy(undefined)
    }
  }
  function apply() {
    if (!preview) return
    try {
      if ((today ?? householdToday(preview.plan.settings.home.zone)) !== preview.day)
        throw new Error(
          'The planning date changed. Cancel and choose the file again to refresh the preview.',
        )
      if (cloud) {
        cloud.save(preview.plan, (saved) => restored(saved, preview.dates), false, true)
        return
      }
      const saved = replacePlan(current, preview.plan, account)
      restored(saved, preview.dates)
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  return (
    <section className="backup-view" aria-label="Household backups">
      <div className="page-title">
        <div className="kicker">Household data</div>
        <h1>Backup &amp; restore</h1>
      </div>
      <div className="backup-columns">
        <section className="panel backup-current">
          <div className="backup-eyebrow">
            <Download size={20} />
            {cloud ? 'Current cloud plan' : 'In this browser'}
          </div>
          {recovery ? (
            <>
              <h2>Unreadable household</h2>
              <p className="muted">
                Keep the original file for troubleshooting before replacing it. It cannot be used as a
                verified backup.
              </p>
            </>
          ) : (
            <>
              <Summary plan={current} />
              <p className="muted">
                Save profiles, meals, budgets, product matches, manual prices and history in one unencrypted
                JSON file. Keep it private.
              </p>
            </>
          )}
          <div className="backup-save">
            <button className="primary" disabled={!!busy} onClick={saveFile}>
              {busy === 'write'
                ? 'Preparing file…'
                : recovery
                  ? 'Download original data'
                  : 'Download backup'}
              <Download size={19} />
            </button>
            {filename && (
              <p className="backup-ok" role="status">
                <CheckCircle2 size={17} />
                Check your downloads for {filename}
              </p>
            )}
            {exportError && (
              <p className="notice" role="alert">
                {exportError}
              </p>
            )}
          </div>
        </section>
        <section className="panel backup-load" aria-live="polite">
          {cloud?.adult ? (
            <>
              <h2>Restore a household</h2>
              <p className="muted">Only the household owner can replace the cloud plan from a backup.</p>
            </>
          ) : preview ? (
            <Review
              cloud={cloud}
              preview={preview}
              restore={apply}
              cancel={() => {
                setPreview(undefined)
                setError('')
              }}
            />
          ) : (
            <>
              <div className="backup-eyebrow">
                <RotateCcw size={20} />
                From a file
              </div>
              <h2>Restore a household</h2>
              <p className="muted">
                Choose a Meal Tally backup to check its contents. You’ll see a preview before anything
                changes.
              </p>
              <input
                type="file"
                hidden
                ref={picker}
                accept=".json,application/json"
                aria-label="Backup file"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void open(file)
                }}
              />
              <button
                className="backup-picker"
                disabled={!!busy}
                onClick={() => picker.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (e.dataTransfer.files.length !== 1) {
                    setError('Choose one backup at a time.')
                    return
                  }
                  void open(e.dataTransfer.files[0])
                }}
              >
                <span>
                  <FileUp size={29} />
                </span>
                <b>{busy === 'read' ? 'Checking backup…' : 'Choose backup'}</b>
                <small>Or drop a JSON file here · Up to 16 MB</small>
              </button>
              <p className="backup-caption">
                Restoring replaces the saved household{' '}
                {cloud ? 'on all connected devices' : 'on this device'}. Download a copy first to keep your
                current plan.
              </p>
            </>
          )}
          {error && (
            <p className="notice" role="alert">
              {error} Your saved data is unchanged.
            </p>
          )}
        </section>
      </div>
      <div className="local-note">
        <LockKeyhole size={21} />
        <div>
          <strong>Keep your backup private</strong>
          <p>
            Files are unencrypted. Anyone with the file can read names, measurements, goals, weigh-ins and
            intake. Store it somewhere private.{' '}
            {cloud
              ? 'Meal Tally checks the file here and uploads the plan only after you confirm.'
              : 'Meal Tally processes the file in this browser.'}
          </p>
        </div>
      </div>
    </section>
  )
}
