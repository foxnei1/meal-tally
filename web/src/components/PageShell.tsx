import type { ReactNode } from 'react'
import { CalendarDays, ChevronDown, SlidersHorizontal, Sunrise } from 'lucide-react'
import { adults, type Adult } from '../app/sample'

const icons = { Today: Sunrise, Week: CalendarDays, Schedule: SlidersHorizontal }
export type Page = keyof typeof icons
type HeaderProps = {
  member: Adult
  onMember: (id: Adult) => void
  page: Page
  go: (page: Page) => void
  children?: ReactNode
}

export function PageShell({ member, onMember, page, go, children }: HeaderProps) {
  return (
    <header className={'masthead ' + (children ? 'with-stats' : '')}>
      <div className="topline">
        <div className="wrap topbar">
          <button className="brand" onClick={() => go('Today')} aria-label="Meal Tally home">
            <img src="/bowl.svg" alt="" />
            Meal Tally
          </button>
          <nav aria-label="Meal planner">
            {(Object.keys(icons) as Page[]).map((tab) => {
              const Icon = icons[tab]
              return (
                <button key={tab} onClick={() => go(tab)} aria-current={page === tab ? 'page' : undefined}>
                  <span>
                    <Icon size={19} />
                  </span>
                  {tab}
                </button>
              )
            })}
          </nav>
          <label className="profile">
            <b aria-hidden="true">{member}</b>
            <select
              aria-label="Active adult"
              value={member}
              onChange={(e) => onMember(e.target.value as Adult)}
            >
              {adults.map((id) => (
                <option value={id} key={id}>
                  Adult {id}
                </option>
              ))}
            </select>
            <ChevronDown size={16} />
          </label>
        </div>
      </div>
      {children}
    </header>
  )
}

export function Waves() {
  return (
    <svg className="waves" viewBox="0 0 1200 160" fill="none" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 13 }, (_, i) => (
        <path
          key={i}
          d={`M-20 ${111 + i * 6} C225 ${258 + i * 2} 325 ${6 + i * 7} 535 ${95 + i * 6} S815 ${159 + i * 4} 1020 ${92 + i * 8} Q1160 ${39 + i * 9} 1230 ${82 + i * 8}`}
        />
      ))}
    </svg>
  )
}
