import type { Plan } from '../../domain/nutrition/types'
import { fmt, weekdays } from '../../app/sample'

export function reviewMessages(plans: Record<string, Plan>) {
  return Object.entries(plans).flatMap(([id, p]) => {
    if (p.status === 'infeasible') {
      const where = p.reason.day === null ? 'this week' : weekdays[p.reason.day]
      const reason = p.reason
      const bound =
        'bound_kcal' in reason && reason.day !== null
          ? ` The ${reason.code === 'MAX_ENERGY' ? 'maximum' : 'minimum'} is ${fmt(reason.bound_kcal)} kcal for a ${fmt(p.targets[reason.day])} kcal target.`
          : ''
      return [
        `Adult ${id} cannot meet the target for ${where} with this menu.${bound} Try another day or undo your changes.`,
      ]
    }
    if (p.status === 'optimal') return []
    return p.days.flatMap((d, i) => {
      const misses = []
      if (Math.abs(d.delta_kcal) > 15) misses.push(`${d.delta_kcal > 0 ? '+' : ''}${d.delta_kcal} kcal`)
      if (d.delta_protein_mg < 0) misses.push(`${d.delta_protein_mg / 1000} g protein`)
      if (d.delta_fiber_mg < 0) misses.push(`${d.delta_fiber_mg / 1000} g fiber`)
      return misses.length ? [`Adult ${id} · ${weekdays[i]} · ${misses.join(', ')}`] : []
    })
  })
}
