import { it, expect } from 'vitest'
import { calendar, initialSettings } from './calendar'
import { catalog } from '../domain/catalog/generated'
import { addAmounts, q } from '../domain/nutrition/exact'
import { solve } from '../domain/nutrition/household'
import {
  aisles,
  bagPreview,
  checkedFor,
  groceryMarkdown,
  itemRows,
  purchase,
  ratio,
  reconcile,
  staples,
  toggleItem,
  withBags,
} from './kitchen'
const today = '2026-06-16'
const household = structuredClone(initialSettings)
household.home.family = {
  'family-aa': { kind: 'child', name: 'Cleo', quarters: 2, ageBand: '3-5', exclude: [], slots: [0, 2] },
  'family-bb': { kind: 'adult', name: 'Sam', quarters: 3, ageBand: null, exclude: [], slots: [0, 1, 2] },
}
const dates = calendar(today, household)
it('ties every purchase to the resolved shares, raw bags and daily cooked staples for both bag modes', () => {
  for (const base of dates.weeks)
    for (const mode of ['individual', 'shared_dinner'] as const) {
      const { data } = bagPreview(base, mode)
      const baseline = solve(catalog, { ...base.week, bagging: mode })
      expect(data.groceries).toEqual(baseline.groceries)
      expect(data.prep).toEqual(baseline.bags)
      const rows = itemRows(data)
      expect(rows.length).toEqual(Object.keys(data.groceries).length)
      for (const { id, row, aisle } of rows) {
        expect(aisles).toContain(aisle)
        expect(addAmounts(Object.values(row.shares)).equals(row.required)).toBe(true)
        expect(q(row.required).add(row.surplus).equals(row.buy)).toBe(true)
        const bags = data.prep.filter((b) => b.ingredient === id)
        if (bags.length) {
          expect(purchase(id, row).form).toBe('raw')
          expect(addAmounts(bags.map((b) => b.raw)).equals(row.required)).toBe(true)
        }
      }
      for (const grain of staples(data)) {
        expect(addAmounts(grain.days).equals(grain.total)).toBe(true)
      }
    }
})
it('shows package surplus only on purchases, preserves preparation state and exports the selected list', () => {
  const base = dates.weeks[0]
  const all = itemRows(base)
  const individual = itemRows(base, 'family-aa')
  expect(individual.every((r) => r.details === '' && r.row.shares['family-aa'] !== undefined)).toBe(true)
  expect(all.find((r) => r.id === 'quinoa')?.form).toBe('cooked')
  expect(all.find((r) => r.id === 'chicken')?.details).toContain('× 4 oz')
  expect(dates.weeks.flatMap((w) => itemRows(w)).find((r) => r.id === 'tuna')?.form).toBe('drained')
  const shopping = toggleItem({}, base, 'chicken', true)
  const markdown = groceryMarkdown(all, 'June', checkedFor(base, shopping), false)
  expect(markdown).toContain('[x] Chicken breast (raw)')
  expect(markdown).toContain('## Produce')
  expect(markdown.match(/^- \[/gm)).toHaveLength(all.length)
  const one = groceryMarkdown(individual, 'Cleo', {}, true)
  expect(one).not.toContain('[ ]')
  expect(one).not.toContain(' extra')
})
it('reviews checked changes even when pack rounding leaves the same buy quantity, and drops removals', () => {
  const data = dates.weeks[0]
  const before = data.groceries.chicken
  const next: typeof data = {
    ...data,
    groceries: { ...data.groceries, chicken: { ...before, required: '1/2' } },
  }
  delete next.groceries.quinoa
  let checks = toggleItem({}, data, 'quinoa', true)
  checks = toggleItem(checks, data, 'chicken', true)
  checks = toggleItem(checks, data, 'tomato', true)
  checks = toggleItem(checks, dates.weeks[1], 'chicken', true)
  const result = reconcile(checks, { ...dates, weeks: [next, ...dates.weeks.slice(1)] })
  expect(result.changed.map((r) => r.id).sort()).toEqual(['chicken', 'quinoa'])
  expect(result.changed.find((r) => r.id === 'quinoa')?.after).toBeUndefined()
  expect(Object.keys(checkedFor(next, result.next))).toEqual(['tomato'])
  expect(Object.keys(checkedFor(dates.weeks[1], result.next))).toEqual(['chicken'])
  expect(Object.keys(checkedFor(data, checks))).toHaveLength(3)
})
it('previews only the selected week, reduces fractional ratios and restores the household default', () => {
  const preview = bagPreview(dates.weeks[1], 'individual')
  expect(preview.data.bags).toBeGreaterThan(dates.weeks[1].bags)
  expect(preview.data.plans).toBe(dates.weeks[1].plans)
  const settings = withBags(household, preview.data)
  const refreshed = calendar(today, settings)
  expect(refreshed.weeks[0]).toEqual(dates.weeks[0])
  expect(refreshed.weeks[1]).toEqual(preview.data)
  expect(refreshed.weeks[2]).toEqual(dates.weeks[2])
  expect(withBags(settings, dates.weeks[1]).baggingByWeek).toEqual({})
  expect(ratio({ ...preview.data.prep[0], portions: { A: '5/2', B: '15/4', C: '5/4' } })).toBe('2 : 3 : 1')
})
