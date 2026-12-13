import { date } from './schedule'
import { exact, InputError, positive, q, sum } from './exact'
import type { Amount } from './types'

export type Intake =
  | { status: 'untracked' }
  | { status: 'as_planned'; revision: string; kcal: number }
  | { status: 'adjusted' | 'replaced'; kcal: number }
export type History = {
  first_weigh_in: string
  latest_weigh_in: string
  weights_lb: Record<string, Amount | null>
  intake: Record<string, Intake>
  goals_lb_per_week: Record<string, Amount | null>
  exclude_first_week?: boolean
}

function confirmed(row: Intake | undefined) {
  if (!row) return null
  if (row.status === 'untracked' && !('kcal' in row)) return null
  if (
    row.status === 'untracked' ||
    !['as_planned', 'adjusted', 'replaced'].includes(row.status) ||
    (row.status === 'as_planned' && !row.revision) ||
    !Number.isSafeInteger(row.kcal) ||
    row.kcal < 0
  )
    throw new InputError('INVALID_INTAKE')
  return row.kcal
}

export function asPlanned(
  day: string,
  published: { revision: string; kcal: Record<string, number> },
): Intake {
  date(day)
  const entry: Intake = { status: 'as_planned', revision: published.revision, kcal: published.kcal[day] }
  confirmed(entry)
  return entry
}

export function calibrate(h: History) {
  const first = date(h.first_weigh_in),
    latest = date(h.latest_weigh_in)
  const span = first.until(latest).days,
    earliest = h.exclude_first_week ? 28 : 21
  if (span < 0 || span % 7 || ('exclude_first_week' in h && typeof h.exclude_first_week !== 'boolean'))
    throw new InputError('INVALID_INTERVAL')
  const days = Array.from({ length: Math.max(span, earliest) + 1 }, (_, i) =>
    first.add({ days: i }).toString(),
  )
  let missing_weights: string[] = [],
    missing_intake: string[] = []
  for (let end = days.length - 1; end >= earliest; end -= 7) {
    const readings = [21, 14, 7, 0].map((delta) => days[end - delta])
    const required = h.exclude_first_week ? [days[0], ...readings] : readings
    const period = days.slice(end - 21, end)
    const missing = required.filter((d) => d > h.latest_weigh_in || h.weights_lb[d] == null)
    const unknown = period.filter((d) => confirmed(h.intake[d]) === null)
    if (end === days.length - 1) {
      missing_weights = missing
      missing_intake = unknown
    }
    if (missing.length || unknown.length) continue
    const weights = readings.map((d) => positive(h.weights_lb[d]!))
    const losses = weights.slice(0, 3).map((w, i) => w.sub(weights[i + 1]))
    const change = weights[3].sub(weights[0])
    const total = sum(period.map((d) => confirmed(h.intake[d])!))
    const goals = readings.slice(0, 3).map((d) => h.goals_lb_per_week[d])
    let review: 'faster' | 'slower' | null = null
    if (end === span && goals.every((g) => g != null)) {
      // Signed weekly loss is negative when the adult aims to gain.
      const rates = goals.map((g) => q(g))
      if (rates.every((rate) => rate.equals(rates[0]))) {
        if (losses.every((loss) => loss.sub(rates[0]).gt('1/2'))) review = 'faster'
        if (losses.every((loss) => loss.sub(rates[0]).lt('-1/2'))) review = 'slower'
      }
    }
    return {
      missing_weights,
      missing_intake,
      review,
      window: {
        start: readings[0],
        end: readings[3],
        confirmed_kcal: total,
        change_lb: exact(change),
        weekly_losses_lb: losses.map(exact),
        estimated_kcal_per_day: exact(q(total).sub(change.mul(3500)).div(21)),
      },
    }
  }
  return { missing_weights, missing_intake, review: null, window: null }
}
