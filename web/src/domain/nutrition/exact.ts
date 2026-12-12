import Fraction from 'fraction.js'
import type { Amount } from './types'

export class InputError extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

export function q(value: Amount | undefined) {
  if (typeof value !== 'number' && typeof value !== 'string') throw new InputError('INVALID_NUMBER')
  const text = String(value)
  if (!/^-?\d+(?:\.\d+|\/[1-9]\d*)?$/.test(text)) throw new InputError('INVALID_NUMBER')
  return new Fraction(text)
}
export function positive(value: Amount | undefined, allowZero = false) {
  const f = q(value)
  if (f.lt(0) || (!allowZero && f.equals(0))) throw new InputError('INVALID_NUMBER')
  return f
}
export function integer(value: bigint) {
  const n = Number(value)
  if (!Number.isSafeInteger(n)) throw new InputError('UNSAFE_INTEGER')
  return n
}
export const exact = (f: Fraction): Amount => (f.d === 1n ? integer(f.s * f.n) : f.toFraction())
export function rounded(f: Fraction) {
  if (f.s < 0n) throw new InputError('NEGATIVE_TOTAL')
  return integer((2n * f.n + f.d) / (2n * f.d))
}
export const sum = (items: number[]) => items.reduce((a, b) => a + b, 0)
export const zero = () => new Fraction(0)
export const addAmounts = (items: Amount[]) => items.reduce<Fraction>((s, v) => s.add(q(v)), zero())
