import { localTime } from '../app/sample'
import { clock } from '../domain/nutrition/schedule'

export const windows = Array.from({ length: 37 }, (_, i) => ({
  time: clock(i * 30),
  label: localTime(clock(i * 30)) + ' – ' + localTime(clock(i * 30 + 360)),
}))
export function Toggle({ on, label, toggle }: { on: boolean; label: string; toggle: () => void }) {
  return (
    <button className="toggle" role="switch" aria-checked={on} aria-label={label} onClick={toggle}>
      <span />
    </button>
  )
}
