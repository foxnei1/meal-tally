import type { Diner } from '../../domain/nutrition/types'

export function YoungDinerNote({ bands }: { bands: Diner['ageBand'][] }) {
  if (!bands.some((band) => band === '1-2' || band === '3-5')) return null
  return (
    <p>
      <strong>For young children</strong> · Adapt these adult directions before serving. Avoid whole or
      chopped nuts, hard chunks, whole olives and dried dates. Mash beans and berries. Thin tahini into a sauce. Supervise meals.{' '}
      <a
        href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html"
        target="_blank"
        rel="noreferrer"
      >
        CDC choking prevention
      </a>
    </p>
  )
}
