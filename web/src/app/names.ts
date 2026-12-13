import { createContext, useContext } from 'react'
import { namesOf, sampleHome } from './household'

export const NamesContext = createContext(namesOf(sampleHome))
export const useNames = () => useContext(NamesContext)
