import { useState } from 'react'
import { registerPlugin } from '@capacitor/core'
import { android } from '../../native/notifications'
import { Printer } from 'lucide-react'
import { quantity, type Change } from '../../app/kitchen'
import { food } from '../../app/sample'
const printer = registerPlugin<{ print: () => Promise<void> }>('MealPrint')

export function Print({ label, className = 'k-button' }: { label: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  async function print() {
    setFailed(false)
    try {
      if (android) await printer.print()
      else window.print()
    } catch {
      setFailed(true)
    }
  }
  return (
    <>
      <button type="button" className={className} onClick={() => void print()}>
        <Printer size={17} />
        {label}
      </button>
      {failed && <p className="notice" role="alert">Couldn’t open print preview. Try again or print from your browser.</p>}
    </>
  )
}

export function Purchases({ changes }: { changes: Change[] }) {
  return (
    <div className="purchase-changes">
      {changes.map(({ start, id, before, after }) => (
        <div key={start + id}>
          <b>{food(id).name}</b>
          <span>
            Need {before ? quantity(before.required, before.unit) : '—'} →{' '}
            {after ? quantity(after.required, after.unit) : 'Removed'}
          </span>
          <span>
            Buy {before ? quantity(before.buy, before.unit) : '—'} →{' '}
            {after ? quantity(after.buy, after.unit) : 'Removed'}
            {before && after && before.product !== after.product
              ? ' · Product changed'
              : before && after && before.pack !== after.pack
                ? ' · Pack changed'
                : ''}
          </span>
        </div>
      ))}
    </div>
  )
}
