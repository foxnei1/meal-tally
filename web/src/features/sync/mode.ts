import { createContext, useContext } from 'react'
import type { LocalPlan } from '../../data/planRecord'
export type Cloud = {
  plan: LocalPlan
  profile?: string
  adult?: boolean
  manageAccess?: () => void
  save: (next: LocalPlan, done: (result: LocalPlan) => void, shoppingOnly?: boolean) => void
  editing: (active: boolean) => void
}
export const CloudMode = createContext(false)
export const useCloudMode = () => useContext(CloudMode)
