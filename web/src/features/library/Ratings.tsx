import { useContext, createContext, useState } from 'react'
import { Star } from 'lucide-react'
import { sampleHome, type Home } from '../../app/household'
import { emptyLibrary, summary, rootOf, rate, type Library } from '../../domain/catalog/library'
import { storageMessage } from '../../data/localStorageRepository'
import './cookbook.css'

export const Cookbook = createContext<{
  library: Library
  home: Home
  member: string
  save: (library: Library, done?: () => void) => void
}>({
  library: emptyLibrary,
  home: sampleHome,
  member: sampleHome.lead,
  save: () => {},
})
export const useCookbook = () => useContext(Cookbook)
export function Score({ dish }: { dish: string }) {
  const { library } = useCookbook()
  const { count, average } = summary(library, dish)
  return (
    <span className="dish-score">
      <Star size={14} fill={count ? 'currentColor' : 'none'} />
      {average ? average.toFixed(1) + ' · ' + count + (count === 1 ? ' rating' : ' ratings') : 'Unrated'}
    </span>
  )
}
export function Ratings({ dish }: { dish: string }) {
  const { library, home, member, save } = useCookbook()
  const people = { ...home.profiles, ...home.family }
  const [picked, select] = useState(member)
  const who = people[picked] ? picked : member
  const scores = library.ratings[rootOf(dish)] ?? {}
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  function assign(n: number) {
    setNote('')
    setError('')
    try {
      save(rate(library, dish, who, n), () =>
        setNote((n ? 'Saved' : 'Cleared') + ' ' + people[who].name + '’s rating.'),
      )
    } catch (e) {
      setError(storageMessage(e))
    }
  }
  return (
    <section className="rating-box" aria-label="Family ratings">
      <div>
        <strong>Family rating</strong>
        <Score dish={dish} />
      </div>
      <div className="rate-controls">
        <label>
          Rate for
          <select
            aria-label="Rate for"
            value={who}
            onChange={(e) => {
              select(e.target.value)
              setNote('')
              setError('')
            }}
          >
            {Object.entries(people).map(([id, p]) => (
              <option key={id} value={id}>
                {p.name}
                {home.family[id]?.kind === 'child' ? ' · Child' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="rate-stars" role="group" aria-label={'Stars for ' + people[who].name}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={scores[who] === n}
              aria-label={n + (n === 1 ? ' star' : ' stars')}
              onClick={() => assign(n)}
            >
              <Star size={23} fill={scores[who] >= n ? 'currentColor' : 'none'} />
            </button>
          ))}
        </div>
        {!!scores[who] && (
          <button className="text-link" type="button" onClick={() => assign(0)}>
            Clear rating
          </button>
        )}
      </div>
      <p role="status">{note || 'Select a star to save. Only submitted ratings count.'}</p>
      {error && <p role="alert">{error}</p>}
      <details>
        <summary>Everyone’s ratings</summary>
        {Object.entries(people).map(([id, p]) => (
          <div className="rating-person" key={id}>
            <span>{p.name}</span>
            <b>{scores[id] ? scores[id] + ' / 5' : 'Unrated'}</b>
          </div>
        ))}
      </details>
    </section>
  )
}
