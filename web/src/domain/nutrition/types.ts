// Exact non-integers cross the JSON boundary as reduced fractions.
export type Amount = number | string
export type Equation = 'female' | 'male'
export type Metrics = {
  equation: Equation
  age: Amount
  activity: Amount
  weight_kg?: Amount
  height_cm?: Amount
  weight_lb?: Amount
  height_in?: Amount
}
export type Goal = 'manual_average' | 'loss_rate' | 'maintain' | 'gain_rate'
export type Limits = { meal: number; snack: number }
export type Breakfast = { recipe: string; time: string; quarters: number }
export type Member = {
  lower_weight_target?: true
  breakfast?: Breakfast
  biometrics?: Metrics
  tdee?: Amount
  starting_weight_lb?: Amount
  goal_mode?: Goal
  average?: Amount
  loss_lb_per_week?: Amount
  gain_lb_per_week?: Amount
  adjustment_kcal?: number
  protein: Amount | { goal_weight_lb: Amount; grams_per_lb: Amount }
  fiber?: Amount
  fast?: number | null
  feast?: number | null
  refeed?: number | null
  limits?: Limits
  feast_kcal?: Amount
  daily_18_6?: boolean
  window_start?: string
  first_meal_time?: string
  snack_time?: string
  dinner_time?: string
  mode: 'household' | 'dinner_only' | 'independent'
  exclude: string[]
  menu?: string[][]
  second?: (0 | 1 | undefined)[]
}
export type WeekSettings = {
  members: Record<string, Member>
  week_start: string
  time_zone: string
  feast?: number | null
}
export type Diner = {
  name: string
  kind: 'adult' | 'child'
  ageBand: '1-2' | '3-5' | '6-12' | '13-17' | null
  quarters: number
  slots: number[]
  exclude: string[]
}
export type FamilyConflict = { id: string; day: number; slot: number; ingredient: string }
export type Week = WeekSettings & {
  editions?: import('../catalog/library').Editions
  family?: Record<string, Diner>
  lead: string
  menu: string[][]
  bagging: 'shared_dinner' | 'individual'
}
export type Food = {
  gPerUnit: Amount
  unit: string
  state: string
  kcal: Amount
  protein: Amount
  fiber: Amount
  tags?: string[] | null
  yield?: Amount
  pack?: Amount
  name?: string
  aisle?: string
}
export type Line =
  | Amount
  | {
      min: Amount
      max: Amount
      step: Amount
      base: Amount
      role: string
    }
export type PortionRule = { food: string; amount: number }
export type CatalogMeal = {
  slot: number
  lines: Record<string, Line>
  name?: string
  smallerPortion?: PortionRule
}
export type Catalog = {
  ingredients: Record<string, Food>
  meals: Record<string, CatalogMeal>
}
export type Energy = {
  budget: number
  tdee: Amount
  average: Amount
  bmr: Amount | null
  equation: Equation | null
  goal_mode: Goal
  implied_loss: Amount
  weight_lb: Amount | null
}
export type Warning = {
  code: 'LIMIT_SHORTFALL' | 'LOW_AVERAGE' | 'FAST_WITH_LOW_AVERAGE' | 'LOW_EATING_DAY' | 'HIGH_IMPLIED_LOSS'
  member: string
  stage: 'target' | 'resolved'
  dates: string[]
  value: Amount
  threshold: Amount
  unit: 'lb/week' | 'kcal/day' | 'kcal/week'
}
export type Schedule = {
  daily_18_6: boolean
  window: [string, string] | null
  meal_times: string[][]
  fast_interval: { window_close: string; next_meal: string; minutes: number } | null
}
export type Targets = {
  breakfast?: { day: number; meal: Serving; kcal: number; protein: number; fiber: number }

  limits?: Limits
  dates: string[]
  energy: Energy
  targets: number[]
  schedule: Schedule
  warnings: Warning[]
  protein_floor_mg: number
  fiber_floor_mg: number
}
export type Validation = { status: 'invalid'; reason: { member: string; code: string } }
// Quantities always represent the full plate, including both servings when marked.
export type Serving = { recipe: string; quantities: Record<string, Amount>; count?: 2 }
export type Day = {
  meals: Serving[]
  kcal: number
  delta_kcal: number
  protein_mg: number
  fiber_mg: number
  delta_protein_mg: number
  delta_fiber_mg: number
}
export type Failure =
  | { code: 'MEAL_LIMIT'; slot?: number; minimum_kcal?: number; maximum_kcal?: number }
  | { code: 'MISSING_SLOT'; slot: number }
  | { code: 'EXCLUSION_CONFLICT'; slot: number; ingredient: string }
  | { code: 'MIN_ENERGY' | 'MAX_ENERGY' | 'MIN_ENERGY_WITH_FLOORS'; bound_kcal: number }
  | { code: 'PROTEIN_MAX' | 'FIBER_MAX'; bound_mg: number }
  | { code: 'NO_COMPATIBLE_PORTIONS' | 'WEEKLY_DRIFT' }
export type Plan = Targets &
  (
    | { status: 'infeasible'; reason: Failure & { day: number | null } }
    | { status: 'optimal' | 'approximate'; days: Day[]; weekly_kcal: number; delta_kcal: number }
  )
export type Bag = {
  breakfast?: true
  day: number
  recipe: string
  ingredient: string
  raw: Amount
  portions: Record<string, Amount>
  fish_warning: boolean
  schedule_status: 'NO_VERIFIED_SCHEDULE'
}
export type Grocery = { required: Amount; buy: Amount; surplus: Amount; shares: Record<string, Amount> }
export type Household = {
  conflicts?: FamilyConflict[]
  status: Plan['status'] | 'search_incomplete'
  plans: Record<string, Plan>
  bags: Bag[]
  groceries: Record<string, Grocery>
}
