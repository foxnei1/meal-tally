import { databaseTarget } from './database'
import * as audit from './audit'
import * as fc from 'fast-check'
import { allocation, portions, weekly } from './nutrition'
import { groceries, menus, weeklyMenus } from './planner'
import { progress, recipes } from './records'

function target<T>(description: string, runs: number, property: fc.IProperty<[T]>) {
  return {
    description,
    runs,
    run: (options: { seed: number; numRuns: number; path?: string }) => fc.check(property, options),
  }
}
export const targets = {
  allocation: target('Weekly allocation, rounding, all goals and special days', 5000, allocation),
  portions: target('Exact daily calorie sets vs 64 independent combinations', 1000, portions),
  weekly: target('Weekly combinations and tolerances vs exhaustive search', 1000, weekly),
  backups: databaseTarget('Owner backup, restore and archive with in-memory SQL', 5, 'backups'),
  groceries: target('Family portions, raw bag rounding, attribution and surplus', 100, groceries),
  progress: target('21 days of intake, four weights and incomplete histories', 1000, progress),
  recipes: target('Text/JSON imports, serving conversion, editions and votes', 1000, recipes),
  menus: target('Full week regeneration, meal caps, fasts, exclusions, swaps and reload', 5, menus),
  weeklyMenus: target('Repair drifting days against a two-dinner weekly oracle', 20, weeklyMenus),
  linked: databaseTarget('Restore with an owner-linked profile', 5, 'linked'),
  draft: databaseTarget('Archive retention after restoring a conflict draft', 5, 'draft'),
  restore: target('Grocery invariance under profile ID remapping', 10, audit.restore),
  history: target('Saved week bag and list consistency', 50, audit.history),
  clock: target('Chicago clock changes with a refeed breakfast', 50, audit.clock),
  weightWarning: target('Entered maintenance and weight-based warnings', 50, audit.weightWarning),
  skipWeek: target('Progress review requires aligned weigh-ins', 20, audit.skipWeek),
  sizes: target('Contradictory package mass labels', 50, audit.sizes),
  directions: target('Decimal-leading recipe steps', 50, audit.directions),
}
