import { InputError, positive, q, sum, zero } from './exact'
import type { Energy, Member } from './types'

export function allocate(person: Member, energy: Energy) {
  const { fast, feast, refeed = 2 } = person
  const active = [refeed, fast, feast].filter((d): d is number => d != null)
  if (
    (refeed !== null && !Number.isInteger(refeed)) ||
    active.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  )
    throw new InputError('INVALID_DAY')
  if (new Set(active).size !== active.length) throw new InputError('DAY_COLLISION')
  const cap = q(energy.tdee),
    budget = q(energy.budget)
  let reserve = zero()
  if (feast != null) {
    const fraction = budget.mul('6/25')
    reserve = 'feast_kcal' in person ? positive(person.feast_kcal) : fraction.lt(cap) ? fraction : cap
    if (reserve.gt(cap) || reserve.gte(budget)) throw new InputError('INVALID_FEAST')
  }
  const standard = budget.sub(reserve).div(q(7 - active.length).add(refeed === null ? 0 : '5/4'))
  const values = Array.from({ length: 7 }, (_, day) =>
    day === fast ? zero() : day === feast ? reserve : day === refeed ? standard.mul('5/4') : standard,
  )
  const targets = values.map((f) => f.floor().valueOf())
  const remainders = values.map((v, i) => v.sub(targets[i]))
  const order = targets
    .map((_, i) => i)
    .sort(
      (a, b) => remainders[b].compare(remainders[a]) || Number(a === feast) - Number(b === feast) || a - b,
    )
  let rest = energy.budget - sum(targets)
  for (const i of order) {
    if (!rest) break
    if (i === fast || (i === feast && cap.lt(targets[i] + 1))) continue
    targets[i]++
    rest--
  }
  if (rest || targets.some((n, i) => !n && i !== fast)) throw new InputError('INVALID_ALLOCATION')
  return targets
}
