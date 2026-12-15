import { useMemo, useEffect, useState } from 'react'
import type { PlannedWeek, Settings } from '../../app/calendar'
import { canSuggest, compatible, swapRanking, swapStatus, type SwapStatus } from '../../app/preferences'
import { conflicts, diners, previewSwap, type Selection } from '../../app/swaps'

type Checks = Partial<Record<string, SwapStatus>>
const order = (s?: SwapStatus) =>
  compatible(s) ? 0 : canSuggest(s) ? 1 : s === 'Review' ? 2 : s === 'No fit' ? 3 : 4

// Recheck the entire week including fixed breakfasts and extra servings.
// Yield between candidates so the user can navigate away during the search.
export function useSuggestions(
  data: PlannedWeek,
  selection: Selection,
  settings: Settings,
  enabled = true,
  ratings = true,
) {
  const { home, library } = settings
  const { day, slot, source, index } = selection
  const task = useMemo(() => {
    const choice = { day, slot, source, index }
    const people = diners(data, choice)
    const items = enabled ? swapRanking(data, choice, library, ratings) : []
    return { choice, items, people }
  }, [day, slot, source, index, enabled, data, library, ratings])
  const [result, store] = useState<{ task: typeof task; checks: Checks }>()
  useEffect(() => {
    if (!task.items.length) return
    const checks: Checks = {}
    let at = 0
    let job: number
    function step() {
      const { key } = task.items[at++]
      checks[key] = conflicts(home, task.people, key, data.week.editions).length
        ? 'Excluded'
        : swapStatus(previewSwap(data, task.choice, key), data)
      store({ task, checks: { ...checks } })
      if (at < task.items.length) job = window.setTimeout(step, 0)
    }
    job = window.setTimeout(step, 0)
    return () => window.clearTimeout(job)
  }, [data, task, home])
  const checks: Checks = result?.task === task ? result.checks : {}
  const pending = task.items.some((item) => !checks[item.key])
  const sorted = pending
    ? task.items
    : [...task.items].sort((a, b) => order(checks[a.key]) - order(checks[b.key]))
  const top = task.people.length
    ? sorted.filter(({ key, match }) => canSuggest(checks[key]) && !match.low).slice(0, 3)
    : []
  return { checks, sorted, top, pending }
}
