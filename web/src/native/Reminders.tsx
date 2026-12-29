import { useEffect, useEffectEvent, useState } from 'react'
import { inDemo } from '../features/auth/reviewMode'
import {
  AlarmClock,
  Bell,
  CalendarDays,
  CookingPot,
  Moon,
  Scale,
  ShoppingBasket,
  Sunrise,
  Timer,
} from 'lucide-react'
import { calendar, householdToday, type Calendar } from '../app/calendar'
import { weekdays } from '../app/sample'
import type { LocalPlan } from '../data/planRecord'
import type { Cloud } from '../features/sync/mode'
import {
  android,
  enableNotifications,
  lastSchedule,
  reconcileNotifications,
  rememberReminderMember,
  routeTaps,
  type Destination,
  type Refresh,
  type Tap,
} from './notifications'
import {
  categories,
  channels,
  confirmedDays,
  defaults,
  matchesTap,
  schedule,
  type Alert,
  type Category,
  type Preferences,
} from './schedule'
import './reminders.css'

const icons = [ShoppingBasket, CookingPot, Timer, Sunrise, CalendarDays, Scale]
const hints = [
  'Sunday at 8 AM',
  'Sunday at 1 PM',
  'Unavailable until a cooking schedule is verified.',
  '10:30 AM when meals are still ahead',
  'At the start and end of your scheduled fast',
  'Choose a morning below',
]
const clock = /^([01]\d|2[0-3]):[0-5]\d$/
const demoPreferences = new Map<string, Preferences>()
function read(key: string): Preferences {
  if (inDemo()) return demoPreferences.get(key) ?? defaults
  try {
    const values = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      Array.isArray(values?.enabled) &&
      values.enabled.every((c: Category) => categories.includes(c) && c !== 'kitchen_timers') &&
      clock.test(values.quietFrom) &&
      clock.test(values.quietTo) &&
      clock.test(values.morning) &&
      values.morning < '12:00' &&
      Number.isInteger(values.weekday) &&
      weekdays[values.weekday]
    )
      return values
  } catch {
    /* A damaged device preference must never block the planner. */
  }
  return defaults
}

type Props = {
  visible: boolean
  scope: string
  member: string
  plan: LocalPlan
  dates: Calendar
  cloud?: Cloud
  open: (page: Destination) => void
}
export function Reminders({ visible, scope, member, plan, dates, cloud, open }: Props) {
  const key = 'meal-tally.reminders.' + scope
  const [settings, setSettings] = useState(() => read(key))
  const [result, setResult] = useState<{ status: Refresh; alerts: Alert[]; updated: number }>()
  const [issue, setIssue] = useState('')
  const [refreshIssue, setRefreshIssue] = useState(false)
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const { home } = plan.settings
  const zone = home.zone
  const configured = plan.configured && plan.revision > 0
  const allowed = configured && !cloud?.stale
  const enabled = configured && settings.enabled.length > 0
  const active = enabled && !cloud?.stale
  const refresh = () => setTick((n) => n + 1)
  const onTap = useEffectEvent((tap: Tap) => {
    if (!active || !settings.enabled.includes(tap.category) || (cloud?.expires ?? Infinity) <= Date.now()) return
    let id: string | null
    try {
      id = localStorage.getItem('meal-tally.reminders.installation')
    } catch {
      return
    }
    if (
      id &&
      matchesTap(id + scope, householdToday(zone), tap.category, tap.id, tap.at, zone)
    ) open(channels[tap.category][2])
  })
  const getHistory = useEffectEvent(() =>
    cloud ? cloud.history() : Promise.resolve(plan.history ?? []),
  )
  useEffect(() => routeTaps((tap) => onTap(tap)), [])
  useEffect(() => {
    rememberReminderMember(enabled ? scope : undefined)
  }, [enabled, scope])
  useEffect(() => {
    if (!active) return
    const context = () => householdToday(zone) + Intl.DateTimeFormat().resolvedOptions().timeZone
    let last = context()
    const timer = window.setInterval(() => {
      const next = context()
      if (last !== next) {
        last = next
        refresh()
      }
    }, 60000)
    const resume = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('focus', resume)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('focus', resume)
    }
  }, [active, zone])
  useEffect(() => {
    if (!android && !visible) return
    let current = true
    async function update() {
      const token = key + '/' + plan.revision + '/' + JSON.stringify(settings)
      // Cancel before loading a new revision. A failed history read must
      // not leave a previous member's alerts on this installation.
      if (android && (!active || localStorage.getItem(lastSchedule) !== token)) {
        await reconcileNotifications([], true)
        if (!current) return
        localStorage.removeItem(lastSchedule)
      }
      if (!current) return
      let alerts: Alert[] = []
      if (active) {
        const history = await getHistory()
        if (!current) return
        const today = householdToday(zone)
        const view =
          dates.weeks[0].plans[member]?.dates[dates.todayIndex] === today
            ? dates
            : calendar(today, plan.settings)
        const days = confirmedDays(
          view,
          member,
          history.filter((w) => w.revision <= plan.revision),
          zone,
          settings.enabled.includes('fasting_cues') ? plan.settings : undefined,
        )
        const idKey = 'meal-tally.reminders.installation'
        const id = localStorage.getItem(idKey) ?? crypto.randomUUID()
        localStorage.setItem(idKey, id)
        alerts = schedule(days, settings, zone, Date.now(), id + scope).filter(
          (a) => a.at < (cloud?.expires ?? Infinity),
        )
      }
      const status = await reconcileNotifications(alerts)
      if (!current) return
      if (android && status === 'ready' && active) localStorage.setItem(lastSchedule, token)
      setResult({ status, alerts, updated: Date.now() })
      setRefreshIssue(false)
    }
    let timer: number | undefined
    let retries = 0
    function attempt() {
      void update().catch(() => {
        if (!current) return
        setRefreshIssue(true)
        if (active && retries < 4)
          timer = window.setTimeout(attempt, 5000 * 2 ** retries++)
      })
    }
    attempt()
    return () => {
      window.clearTimeout(timer)
      current = false
    }
  }, [tick, key, active, scope, zone, plan, member, dates, settings, cloud?.expires, visible])

  async function change(next: Preferences) {
    if (busy) return
    setBusy(true)
    try {
      if (!settings.enabled.length && next.enabled.length && !(await enableNotifications())) {
        setIssue('Reminders unavailable. Allow notifications in Android settings to turn them on.')
        return
      }
      if (inDemo()) demoPreferences.set(key, next)
      else localStorage.setItem(key, JSON.stringify(next))
      setIssue('')
      setSettings(next)
    } catch {
      setIssue('Couldn’t change reminder settings on this device.')
    } finally {
      setBusy(false)
    }
  }
  if (!visible) return null
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
  const blocked = result?.status === 'denied'
  return (
    <section className="reminder-view">
      <h1>Reminders</h1>
      <p>
        For {home.profiles[member].name} on this device · {zone.replaceAll('_', ' ')}
      </p>
      {!android && (
        <p className="notice">Web preview only. Install the Android app to receive notifications.</p>
      )}
      {issue && (
        <p className="notice" role="alert">
          {issue}
        </p>
      )}
      {refreshIssue && (
        <p className="notice" role="alert">
          Couldn’t refresh reminders. Reconnect and try again. Older alerts may still appear.
        </p>
      )}
      {blocked && (
        <p className="notice">Notifications are off in Android settings. Your planner still works.</p>
      )}
      <div className="reminder-layout">
        <div className="panel">
          <h2>
            <Bell /> On this device
          </h2>
          {categories.map((id, i) => {
            const Icon = icons[i]
            const checked = settings.enabled.includes(id)
            return (
              <label className="reminder-row" key={id}>
                <Icon size={20} aria-hidden="true" />
                <span>
                  {channels[id][0]}
                  <small>{hints[i]}</small>
                </span>
                <input
                  type="checkbox"
                  aria-label={channels[id][0]}
                  checked={checked}
                  disabled={busy || id === 'kitchen_timers'}
                  onChange={() =>
                    void change({
                      ...settings,
                      enabled: checked
                        ? settings.enabled.filter((c) => c !== id)
                        : [...settings.enabled, id],
                    })
                  }
                />
              </label>
            )
          })}
          {settings.enabled.includes('weigh_in') && (
            <div className="reminder-pair">
              <label>
                Weigh-in day
                <select
                  value={settings.weekday}
                  onChange={(e) => void change({ ...settings, weekday: Number(e.target.value) })}
                >
                  {weekdays.map((day, i) => (
                    <option key={day} value={i}>
                      {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Morning
                <input
                  type="time"
                  max="11:59"
                  value={settings.morning}
                  onChange={(e) => {
                    if (clock.test(e.target.value) && e.target.value < '12:00')
                      void change({ ...settings, morning: e.target.value })
                  }}
                />
              </label>
            </div>
          )}
          <h2>
            <Moon /> Quiet hours
          </h2>
          <div className="reminder-pair">
            {(['quietFrom', 'quietTo'] as const).map((field) => (
              <label key={field}>
                {field === 'quietFrom' ? 'From' : 'Until'}
                <input
                  type="time"
                  value={settings[field]}
                  onChange={(e) => {
                    if (clock.test(e.target.value)) void change({ ...settings, [field]: e.target.value })
                  }}
                />
              </label>
            ))}
          </div>
          <small>
            Alerts during quiet hours are skipped. Set both times alike to allow alerts all day.
          </small>
        </div>
        <div className="panel">
          <h2>
            <AlarmClock /> Next seven days
          </h2>
          {!allowed ? (
            <p>
              {cloud?.stale
                ? 'Load the latest plan to update reminders.'
                : 'Save your household to start scheduling reminders.'}
            </p>
          ) : !active ? (
            <p>Choose a reminder to see when it will appear.</p>
          ) : refreshIssue ? null : !result ? (
            <p>Checking saved weeks…</p>
          ) : (
            !blocked &&
            !issue &&
            (result.alerts.length ? (
              result.alerts.map((a) => (
                <div className="reminder-next" key={a.id}>
                  <strong>
                    {channels[a.channelId][0]}
                    {a.channelId === 'fasting_cues' ? ' · ' + a.event : ''}
                  </strong>
                  <time dateTime={new Date(a.at).toISOString()}>{fmt.format(a.at)}</time>
                </div>
              ))
            ) : (
              <p>No upcoming alerts. Check quiet hours and save the current weeks in Week.</p>
            ))
          )}
          {result && <small>Last refresh · {fmt.format(result.updated)}</small>}
          <small>
            Only saved weeks count. Reopen the app each week. Offline alerts can reflect an older plan.
            Android may delay delivery. Never rely on reminders for food safety.
          </small>
          <button className="secondary" type="button" onClick={refresh}>
            Refresh reminders
          </button>
        </div>
      </div>
    </section>
  )
}
