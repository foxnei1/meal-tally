import { catalog } from '../domain/catalog/generated'
import { resolve } from '../domain/nutrition/household'
import { dayOptions } from '../domain/nutrition/scaler'
import { menuRow, rotation, type Calendar, type Settings } from './calendar'
import { familyConflicts } from '../domain/nutrition/family'

// Only search the 21 curated daily combinations. The whole week still needs
// to pass solve() and be explicitly reviewed before any change is saved.
export function matchMenus(settings: Settings, calendar: Calendar) {
  const menu = settings.menu.slice()
  for (const { week, first, plans, status } of calendar.weeks) {
    if (status !== 'infeasible') continue
    for (let day = 0; day < 7; day++) {
      const index = first + day
      const iso = plans[week.lead].dates[day]
      const preferred = menu[index]
      const candidates = [preferred, ...rotation.map((_, i) => (preferred + i + 1) % rotation.length)]
      let relaxed: number | undefined
      for (const choice of new Set(candidates)) {
        const trial = { ...week, menu: week.menu.slice(), members: { ...week.members } }
        trial.menu[day] = menuRow(settings, choice, iso, 'household')
        if (familyConflicts(catalog, trial, day).length) continue
        let strict = true,
          allowed = true
        for (const id of Object.keys(plans)) {
          const p = plans[id],
            m = week.members[id]
          if (!p.targets[day]) continue
          if (m.menu) {
            const personal = m.menu.slice()
            personal[day] = menuRow(settings, choice, iso, id)
            trial.members[id] = { ...m, menu: personal }
          }
          const row = resolve(catalog, trial, id, day)
          if (!Array.isArray(row)) {
            allowed = false
            break
          }
          const result = dayOptions(catalog, row, p, day, day === m.refeed, day === m.feast)
          if ('failure' in result || !result.bands[1].size) {
            allowed = false
            break
          }
          if (!result.bands[0].size) strict = false
        }
        if (!allowed) continue
        if (strict || choice === preferred) {
          relaxed = choice
          break
        }
        relaxed ??= choice
      }
      if (relaxed !== undefined) menu[index] = relaxed
    }
  }
  return menu
}
