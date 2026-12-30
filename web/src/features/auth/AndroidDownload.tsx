import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, CheckCircle2, Download, Smartphone } from 'lucide-react'
import * as v from 'valibot'
import { shopFetch } from './session'
import './androidDownload.css'

export function AndroidPage({ children }: { children: ReactNode }) {
  return (
    <main className="access android-page">
      <section className="access-card android-card">
        <div className="android-intro">
          <div className="access-photo">
            <span>
              <img src="/bowl.svg" alt="" />
              Meal Tally
            </span>
          </div>
          <div className="android-about">
            <p className="kicker">
              <Smartphone size={16} /> Android pilot
            </p>
            <h1>Meal Tally for Android</h1>
            <p className="muted">Plan meals, check off groceries together and get reminders on your phone.</p>
            <p className="android-version">Signed APK · Android 8 or later</p>
            <p className="android-protection">
              Google Advanced Protection may block installation. Keep it on and{' '}
              <a href="/">use Meal Tally in your browser</a> if the APK is blocked.
            </p>
            <div className="android-qr">
              <img src="/android-qr.svg" alt="QR code for this page" width="123" height="123" />
              <p>
                <strong>On a computer?</strong>Scan with your phone and sign in there to download.
              </p>
            </div>
          </div>
        </div>
        <div className="android-panel">
          {children}
          <a className="android-back" href="/">
            <ArrowLeft size={16} />
            Back to Meal Tally
          </a>
        </div>
      </section>
    </main>
  )
}

// The byte count and digest are only known after signing. Keep them out
// of the web bundle that also ships inside the APK.
const details = v.object({
  version: v.pipe(v.string(), v.regex(/^\d+\.\d+\.\d+$/)),
  build: v.pipe(v.number(), v.integer(), v.minValue(1)),
  sha256: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
  bytes: v.pipe(v.number(), v.integer(), v.minValue(1)),
  notes: v.string(),
})
type Release = v.InferOutput<typeof details>

export function AndroidDownload() {
  const [release, setRelease] = useState<Release | null>()
  useEffect(() => {
    let active = true
    void shopFetch('/api/android/release', {
      headers: { 'X-Meal-Tally': 'android' },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    })
      .then(async (response) => {
        if (!response.ok) throw Error()
        const next = v.parse(details, await response.json())
        if (active) setRelease(next)
      })
      .catch(() => {
        if (active) setRelease(null)
      })
    return () => {
      active = false
    }
  }, [])
  if (release === undefined)
    return (
      <p className="access-message" role="status">
        Checking the latest release…
      </p>
    )
  if (!release)
    return (
      <p className="access-message" role="alert">
        Couldn’t check the latest Android release. Connect to the internet and{' '}
        <a href="/android">try again</a>.
      </p>
    )
  return <Installer release={release} />
}

function Installer({ release }: { release: Release }) {
  const [state, setState] = useState<'ready' | 'saving' | 'saved' | 'failed'>('ready')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function download() {
    if (pending.current) return
    const task = new AbortController()
    pending.current = task
    const timeout = window.setTimeout(() => task.abort(), 120000)
    setState('saving')
    try {
      const response = await shopFetch('/api/android/download', {
        headers: { 'X-Meal-Tally': 'android' },
        signal: task.signal,
        redirect: 'error',
        cache: 'no-store',
      })
      if (!response.ok || response.headers.get('Content-Type') !== 'application/vnd.android.package-archive')
        throw Error()
      const bytes = await response.arrayBuffer()
      if (bytes.byteLength !== release.bytes) throw Error()
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      if (Array.from(hash, (x) => x.toString(16).padStart(2, '0')).join('') !== release.sha256) throw Error()
      if (task.signal.aborted) throw Error()
      const link = document.createElement('a')
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.android.package-archive' }))
      link.href = url
      link.download = 'Meal-Tally-' + release.version + '.apk'
      document.body.append(link)
      try {
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 60000)
      }
      setState('saved')
    } catch {
      setState('failed')
    } finally {
      window.clearTimeout(timeout)
      pending.current = null
    }
  }

  return (
    <div className="android-install">
      <h2>Install version {release.version}</h2>
      <p className="android-version">Build {release.build} · Official Meal Tally APK</p>
      <p className="muted">Already installed? Open the new APK to update it in place.</p>
      <button className="primary" disabled={state === 'saving'} onClick={() => void download()}>
        <Download size={18} />
        {state === 'saving'
          ? 'Downloading and verifying…'
          : 'Download APK · ' + (release.bytes / 1e6).toFixed(1) + ' MB'}
      </button>
      {state === 'saved' && (
        <p role="status" className="android-success">
          <CheckCircle2 size={17} /> File verified. Check your browser’s downloads.
        </p>
      )}
      {state === 'failed' && (
        <p role="alert" className="notice">
          Couldn’t download and verify the installer. Check your connection and reload this page before
          retrying.
        </p>
      )}
      <ol>
        <li>
          Open <strong>Meal-Tally-{release.version}.apk</strong> from Downloads on your phone.
        </li>
        <li>
          If prompted, allow this browser or file manager to install apps. Choose <strong>Install</strong> or{' '}
          <strong>Update</strong>, then turn that permission off again.
        </li>
        <li>Open Meal Tally and sign in. The app has its own session and reminders.</li>
      </ol>
      <details>
        <summary>What’s new and file details</summary>
        <p>{release.notes}</p>
        <p>SHA-256</p>
        <code>{release.sha256}</code>
      </details>
    </div>
  )
}
