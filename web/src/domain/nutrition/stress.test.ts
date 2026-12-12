import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { catalog } from '../catalog/generated'
import { solve } from './household'
import type { Member, Week } from './types'

// The 1C ledgers only contain unquoted scalar fields and space-separated lists.
function records(name: string) {
  const [header, ...rows] = readFileSync('../docs/stress/' + name + '.csv', 'utf8')
    .trimEnd()
    .split(/\r?\n/)
  const keys = header.split(',')
  return rows.map((row) => {
    const fields = row.split(',')
    if (fields.length !== keys.length || row.includes('"')) throw Error('Unexpected stress CSV format')
    return Object.fromEntries(keys.map((key, i) => [key, fields[i]]))
  })
}
const day = (name: string) => {
  if (name === 'off') return null
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(name)
}
function profile(row: Record<string, string>): Member {
  return {
    biometrics: {
      equation: row.equation === 'male' ? 'male' : 'female',
      age: row.age,
      weight_lb: row.weight_lb,
      height_in: row.height_in,
      activity: row.activity,
    },
    goal_mode: row.goal_mode === 'loss_rate' ? 'loss_rate' : 'manual_average',
    average: row.average,
    loss_lb_per_week: row.loss_lb_per_week,
    fast: day(row.fast),
    feast: day(row.feast),
    refeed: day(row.refeed)!,
    daily_18_6: true,
    protein: row.protein_g,
    fiber: row.fiber_g,
    mode: 'household',
    exclude: [],
  }
}
it('reproduces all 450 household outcomes and 540 individual ledgers from 1C', () => {
  const load = (id: string) => JSON.parse(readFileSync('../reference/python/' + id + '.json', 'utf8'))
  const menus = [load('example_week'), ...load('rotations')]
  const trials = records('weeks'),
    members = records('members')
  expect(trials).toHaveLength(450)
  expect(members).toHaveLength(540)
  for (const trial of trials) {
    const rows = members.filter((r) => r.menu === trial.menu && r.case === trial.case)
    const input: Week = {
      week_start: '2026-12-13',
      time_zone: 'America/Chicago',
      lead: 'A',
      bagging: trial.bagging === 'individual' ? 'individual' : 'shared_dinner',
      menu: menus[Number(trial.menu) - 1].menu,
      members: Object.fromEntries(rows.map((row) => [row.adult, profile(row)])),
    }
    const result = solve(catalog, input)
    const key = trial.case + ' / ' + trial.menu
    expect([result.status, result.bags.length, Object.keys(result.groceries).length], key).toEqual([
      trial.status,
      Number(trial.bags),
      Number(trial.purchases),
    ])
    for (const row of rows) {
      const p = result.plans[row.adult]
      const label = key + ' / ' + row.adult
      expect(p.energy.budget, label).toBe(Number(row.budget))
      expect(p.targets.join(' '), label).toBe(row.targets)
      expect(p.status, label).toBe(row.status)
      expect([...new Set(p.warnings.map((w) => w.code))].sort().join(' '), label).toBe(row.warnings)
      if (p.status === 'infeasible') {
        expect(p.reason.code, label).toBe(row.first_block)
      } else {
        expect(p.days.map((d) => d.kcal).join(' '), label).toBe(row.actuals)
        expect(p.delta_kcal, label).toBe(Number(row.weekly_delta))
        expect(Math.max(0, ...p.days.map((d) => -d.delta_protein_mg)), label).toBe(
          Number(row.protein_shortfall_mg),
        )
        expect(Math.max(0, ...p.days.map((d) => -d.delta_fiber_mg)), label).toBe(
          Number(row.fiber_shortfall_mg),
        )
      }
    }
  }
}, 60000)
