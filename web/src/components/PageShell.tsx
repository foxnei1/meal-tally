import { useCloudMode } from '../features/sync/mode'
import { android } from '../native/notifications'
import { useNames } from '../app/names'
import { useState, type ReactNode } from 'react'
import {
  Archive,
  Bell,
  CalendarDays,
  BookOpen,
  ShoppingBasket,
  CookingPot,
  Ellipsis,
  ChartSpline,
  Monitor,
  ChevronDown,
  SlidersHorizontal,
  Sunrise,
  UsersRound,
} from 'lucide-react'
import { type Adult } from '../app/sample'

const icons = {
  Today: Sunrise,
  Week: CalendarDays,
  Groceries: ShoppingBasket,
  Prep: CookingPot,
  Recipes: BookOpen,
  Schedule: SlidersHorizontal,
  Progress: ChartSpline,
  Household: UsersRound,
  Backups: Archive,
  Reminders: Bell,
}
export type Page = keyof typeof icons
type HeaderProps = {
  member: Adult
  onMember: (id: Adult) => void
  page: Page
  go: (page: Page) => void
  children?: ReactNode
}

export function PageShell({ member, onMember, page, go, children }: HeaderProps) {
  const cloud = useCloudMode()
  const names = useNames()
  const [more, setMore] = useState(false)
  const additional = [
    android ? 'Week' : 'Progress',
    'Recipes',
    'Schedule',
    'Household',
    'Backups',
    'Reminders',
  ]
  const short: Partial<Record<Page, string>> = android
    ? { Today: 'Plan', Progress: 'Weigh-in', Groceries: 'Grocery' }
    : {}
  const tabs = Object.keys(icons) as Page[]
  const navigate = (next: Page) => {
    setMore(false)
    go(next)
  }
  return (
    <header className={'masthead ' + (children ? 'with-stats' : '')}>
      <div className="topline">
        <div className="wrap topbar">
          <button className="brand" onClick={() => navigate('Today')} aria-label="Meal Tally home">
            <img src="/bowl.svg" alt="" />
            Meal Tally
          </button>
          {more && (
            <button
              type="button"
              className="more-backdrop"
              aria-label="Close more menu"
              onClick={() => setMore(false)}
            />
          )}
          <nav
            aria-label="Meal planner"
            className={more ? 'expanded-nav' : ''}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setMore(false)
            }}
          >
            {[
              ...tabs.filter((tab) => !additional.includes(tab)),
              ...tabs.filter((tab) => additional.includes(tab)),
            ].map((tab) => {
              const Icon = icons[tab]
              return (
                <button
                  className={additional.includes(tab) ? 'secondary-tab' : ''}
                  key={tab}
                  onClick={() => navigate(tab)}
                  aria-current={page === tab ? 'page' : undefined}
                >
                  <span>
                    <Icon size={19} />
                  </span>
                  {short[tab] ?? tab}
                </button>
              )
            })}
            <button
              className="more-tab"
              type="button"
              aria-expanded={more}
              aria-current={additional.includes(page) ? 'page' : undefined}
              onClick={() => setMore(!more)}
            >
              <span>
                <Ellipsis size={19} />
              </span>
              More
            </button>
          </nav>
          {['Household', 'Groceries', 'Prep', 'Backups'].includes(page) ? (
            <span className="browser-label">
              <Monitor size={17} />
              {cloud ? 'Cloud plan' : 'Local only'}
            </span>
          ) : (
            <label className="profile">
              <b aria-hidden="true">
                {names[member] === 'Adult ' + member ? member : names[member][0].toUpperCase()}
              </b>
              <select
                aria-label="Active adult"
                value={member}
                onChange={(e) => onMember(e.target.value as Adult)}
              >
                {Object.keys(names).map((id) => (
                  <option value={id} key={id}>
                    {names[id]}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} />
            </label>
          )}
        </div>
      </div>
      {children}
    </header>
  )
}

export function Waves() {
  return (
    <svg
      className="waves"
      viewBox="0 0 1200 160"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {Array.from({ length: 13 }, (_, i) => (
        <path
          key={i}
          d={`M-20 ${111 + i * 6} C225 ${258 + i * 2} 325 ${6 + i * 7} 535 ${95 + i * 6} S815 ${159 + i * 4} 1020 ${92 + i * 8} Q1160 ${39 + i * 9} 1230 ${82 + i * 8}`}
        />
      ))}
    </svg>
  )
}
