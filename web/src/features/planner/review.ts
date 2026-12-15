import type { Plan, Warning } from '../../domain/nutrition/types'
import { fmt, weekdays, food, labels, type Adult } from '../../app/sample'
import { type Names } from '../../app/household'
import { q } from '../../domain/nutrition/exact'

function warningText(w: Warning) {
  if (w.code === 'LIMIT_SHORTFALL')
    return (
      'Meal limits leave this week ' +
      fmt(Number(w.threshold) - Number(w.value)) +
      ' kcal below goal (' +
      fmt(Number(w.value)) +
      ' of ' +
      fmt(Number(w.threshold)) +
      '). Review your limits or schedule before saving.'
    )
  const when = w.dates.length === 1 ? w.dates[0] : w.dates[0] + ' – ' + w.dates.at(-1)
  const what = {
    HIGH_IMPLIED_LOSS: 'Implied weekly loss',
    LOW_AVERAGE: 'Low daily average',
    LOW_EATING_DAY: 'Low eating day',
    FAST_WITH_LOW_AVERAGE: 'Fast with a low weekly average',
  }[w.code]
  return `${what} · ${when} · ${w.stage === 'resolved' ? 'Planned' : 'Target'} ${fmt(q(w.value).valueOf())} ${w.unit} · Review threshold ${fmt(q(w.threshold).valueOf())} ${w.unit}.`
}
export function reviewMessages(plans: Record<string, Plan>, names: Names) {
  return Object.entries(plans).flatMap(([id, p]) => {
    const name = names[id as Adult]
    const warnings = p.warnings.map((w) => name + ' · ' + warningText(w))
    if (p.status === 'infeasible') {
      const where = p.reason.day === null ? 'this week' : weekdays[p.reason.day]
      const reason = p.reason
      if (reason.code === 'EXCLUSION_CONFLICT')
        return [
          ...warnings,
          `${name} · ${where} · ${reason.slot === 3 ? 'Breakfast' : labels[reason.slot]} contains ${food(reason.ingredient).name}, which conflicts with a food exclusion.`,
        ]
      if (reason.code === 'MEAL_LIMIT' && reason.day !== null && p.limits) {
        const goal = fmt(p.targets[reason.day]) + ' kcal'
        let detail =
          'These dishes have no portions that meet both the meal limits and the nutrition minimums for the ' +
          goal +
          ' target.'
        if (reason.slot !== undefined && reason.minimum_kcal !== undefined) {
          const limit = reason.slot === 1 ? p.limits.snack : p.limits.meal
          const label = reason.slot === 3 ? 'Breakfast' : labels[reason.slot]
          detail =
            label +
            ' needs at least ' +
            fmt(reason.minimum_kcal) +
            ' kcal. Its limit is ' +
            fmt(limit) +
            ' kcal.'
        } else if (reason.maximum_kcal !== undefined) {
          detail =
            'These dishes reach at most ' +
            fmt(reason.maximum_kcal) +
            ' kcal within your meal limits. The target is ' +
            goal +
            '.'
        }
        const action =
          reason.slot === 3
            ? 'Choose a smaller refeed breakfast.'
            : 'Try matching other dishes to this target.'
        return [...warnings, name + ' · ' + where + ' · ' + detail + ' ' + action]
      }
      const bound =
        'bound_kcal' in reason && reason.day !== null
          ? ` The ${reason.code === 'MAX_ENERGY' ? 'maximum' : 'minimum'} is ${fmt(reason.bound_kcal)} kcal for a ${fmt(p.targets[reason.day])} kcal target.`
          : ''
      return [
        ...warnings,
        `${name} · ${where} · ${
          reason.code === 'PROTEIN_MAX' || reason.code === 'FIBER_MAX'
            ? 'This menu falls short on ' + (reason.code === 'PROTEIN_MAX' ? 'protein' : 'fiber') + '.'
            : reason.code === 'WEEKLY_DRIFT'
              ? 'This combination misses the weekly calorie range.'
              : 'These portions don’t fit the daily target.' + bound
        }`,
      ]
    }
    if (p.status === 'optimal') return warnings
    return [
      ...warnings,
      ...p.days.flatMap((d, i) => {
        const misses = []
        if (Math.abs(d.delta_kcal) > 15) misses.push(`${d.delta_kcal > 0 ? '+' : ''}${d.delta_kcal} kcal`)
        if (d.delta_protein_mg < 0) misses.push(`${d.delta_protein_mg / 1000} g protein`)
        if (d.delta_fiber_mg < 0) misses.push(`${d.delta_fiber_mg / 1000} g fiber`)
        return misses.length ? [`${name} · ${weekdays[i]} · ${misses.join(', ')}`] : []
      }),
    ]
  })
}
