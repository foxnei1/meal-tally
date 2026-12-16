import { exact, InputError, positive, q, rounded, sum } from './exact'
import type { Energy, Member, Metrics, Warning, Amount } from './types'

function measure(
  m: Metrics,
  metric: 'weight_kg' | 'height_cm',
  imperial: 'weight_lb' | 'height_in',
  factor: string,
) {
  if (metric in m === imperial in m) throw new InputError('AMBIGUOUS_UNITS')
  return metric in m ? positive(m[metric]) : positive(m[imperial]).mul(factor)
}
export function estimate(p: Member): Energy {
  let tdee
  let bmr = null,
    weight_lb = null,
    equation = null
  const goal = p.goal_mode ?? 'manual_average'
  if (!['loss_rate', 'gain_rate', 'maintain', 'manual_average'].includes(goal))
    throw new InputError('INVALID_PROFILE')
  if (p.biometrics === undefined) {
    tdee = positive(p.tdee)
    if (p.starting_weight_lb !== undefined) weight_lb = exact(positive(p.starting_weight_lb))
  } else {
    const m = p.biometrics
    if (!m || 'tdee' in p || !['female', 'male'].includes(m.equation) || !p.goal_mode)
      throw new InputError('INVALID_PROFILE')
    const age = positive(m.age),
      activity = positive(m.activity)
    if (age.lt(18) || !['1.2', '1.375', '1.55', '1.725'].some((a) => activity.equals(a)))
      throw new InputError('INVALID_PROFILE')
    equation = m.equation
    const kg = measure(m, 'weight_kg', 'weight_lb', '0.45359237')
    const cm = measure(m, 'height_cm', 'height_in', '2.54')
    const resting = kg
      .mul(10)
      .add(cm.mul('6.25'))
      .sub(age.mul(5))
      .add(equation === 'male' ? 5 : -161)
    if (resting.lte(0)) throw new InputError('INVALID_PROFILE')
    bmr = exact(resting)
    tdee = resting.mul(activity)
    weight_lb = exact(kg.div('0.45359237'))
  }
  let raw = tdee.mul(7)
  if (goal === 'manual_average') raw = positive(p.average).mul(7)
  if (goal === 'loss_rate') raw = raw.sub(positive(p.loss_lb_per_week, true).mul(3500))
  if (goal === 'gain_rate') raw = raw.add(positive(p.gain_lb_per_week).mul(3500))
  if (p.adjustment_kcal !== undefined) raw = raw.add(q(p.adjustment_kcal).mul(7))
  if (raw.lte(0)) throw new InputError('NONPOSITIVE_BUDGET')
  const budget = rounded(raw)
  if (!budget) throw new InputError('NONPOSITIVE_BUDGET')
  return {
    tdee: exact(tdee),
    budget,
    average: exact(q(budget).div(7)),
    implied_loss: exact(tdee.mul(7).sub(budget).div(3500)),
    weight_lb,
    bmr,
    equation,
    goal_mode: p.goal_mode ?? 'manual_average',
  }
}

export function floors(person: Member) {
  const p = person.protein
  const grams =
    typeof p === 'object' && p !== null
      ? positive(p.goal_weight_lb).mul(positive(p.grams_per_lb))
      : positive(p, true)
  return {
    protein_floor_mg: rounded(grams.mul(1000)),
    fiber_floor_mg: rounded(positive(person.fiber === undefined ? 25 : person.fiber, true).mul(1000)),
  }
}

export function review(
  member: string,
  e: Energy,
  dates: string[],
  fast: Member['fast'],
  values: number[],
  stage: Warning['stage'],
) {
  const flags: Warning[] = []
  if (e.weight_lb === null) return flags
  if (e.equation) {
    const threshold = e.equation === 'female' ? 1200 : 1500
    function flag(code: Warning['code'], value: Amount, day?: number) {
      flags.push({
        code,
        member,
        stage,
        dates: day === undefined ? dates : [dates[day]],
        value,
        threshold,
        unit: 'kcal/day',
      })
    }
    const avg = q(sum(values)).div(7)
    if (avg.lt(threshold)) {
      flag('LOW_AVERAGE', exact(avg))
      if (fast != null) flag('FAST_WITH_LOW_AVERAGE', exact(avg), fast)
    }
    values.forEach((v, i) => {
      if (i !== fast && v < threshold) flag('LOW_EATING_DAY', v, i)
    })
  }
  const limit = q(e.weight_lb).div(100)
  const resolvedLoss = q(e.tdee).mul(7).sub(sum(values)).div(3500)
  if (
    stage === 'target'
      ? q(e.implied_loss).gt(limit)
      : q(e.implied_loss).lte(limit) && resolvedLoss.gt(limit)
  )
    flags.push({
      code: 'HIGH_IMPLIED_LOSS',
      member,
      stage,
      dates,
      value: stage === 'target' ? e.implied_loss : exact(resolvedLoss),
      threshold: exact(limit),
      unit: 'lb/week',
    })
  return flags
}
