import { Printer } from 'lucide-react'
import { quantity, type Change } from '../../app/kitchen'
import { food } from '../../app/sample'
export function Print({ label }: { label: string }) {
  return (
    <button type="button" className="k-button" onClick={() => window.print()}>
      <Printer size={17} />
      {label}
    </button>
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
