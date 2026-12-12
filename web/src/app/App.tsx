import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { PageShell, type Page } from '../components/PageShell'
import { Meals } from '../features/planner/Meals'
import { Summary } from '../features/planner/Summary'
import { WeekView } from '../features/planner/WeekView'
import { ScheduleView } from '../features/planner/ScheduleView'
import { calendar, householdToday, plannedGap, planWeek } from './calendar'
import type { Adult } from './sample'

export function App({ today }: { today?: string }) {
  const [{ todayIndex, weeks }, setCalendar] = useState(() => calendar(today ?? householdToday()))
  const [member, setMember] = useState<Adult>('A')
  const [weekIndex, setWeekIndex] = useState(0)
  const [day, setDay] = useState(todayIndex)
  const [page, setPage] = useState<Page>('Today')
  const [upcoming, setUpcoming] = useState(false)
  const { week, plans } = weeks[weekIndex]
  const plan = plans[member]
  const isToday = weekIndex === 0 && day === todayIndex
  const go = (next: Page) => {
    setPage(next)
    window.scrollTo(0, 0)
  }
  const choose = (index: number, weekday: number) => {
    setWeekIndex(index)
    setDay(weekday)
    setUpcoming(false)
    go('Today')
  }
  const edit = () => go('Schedule')
  const showWeek = (index: number) => {
    setWeekIndex(index)
    setUpcoming(false)
    go('Week')
  }
  const showUpcoming = () => {
    setUpcoming(true)
    go('Week')
  }
  return (
    <>
      <PageShell
        page={page === 'Today' && !isToday ? 'Week' : page}
        member={member}
        onMember={setMember}
        go={(next) =>
          next === 'Today' ? choose(0, todayIndex) : next === 'Week' ? showWeek(weekIndex) : edit()
        }
      >
        {page === 'Today' && (
          <Summary
            plan={plan}
            gapHours={plannedGap(weeks, weekIndex, member, plan)?.hours}
            person={week.members[member]}
            day={day}
            setDay={setDay}
            week={() => showWeek(weekIndex)}
          />
        )}
      </PageShell>
      <main className={'wrap ' + page}>
        {page === 'Today' && (
          <Meals
            key={plan.dates[day] + member}
            member={member}
            plans={plans}
            day={day}
            isToday={isToday}
            changeAdult={setMember}
            edit={edit}
            upcoming={showUpcoming}
          />
        )}
        {page === 'Week' && (
          <WeekView
            weeks={weeks}
            weekIndex={weekIndex}
            todayIndex={todayIndex}
            upcoming={upcoming}
            showWeek={showWeek}
            showUpcoming={showUpcoming}
            member={member}
            choose={choose}
            edit={edit}
          />
        )}
        {page === 'Schedule' && (
          <ScheduleView
            weeks={weeks}
            weekIndex={weekIndex}
            member={member}
            select={setMember}
            apply={(value, days) => {
              const next = weeks.slice()
              next[weekIndex] = planWeek(value, days)
              setCalendar({ todayIndex, weeks: next })
              showWeek(weekIndex)
            }}
            back={() => go('Today')}
          />
        )}
      </main>
      <footer className="wrap">
        <span>Sample plan · Changes reset on reload</span>
        <button
          onClick={() => {
            const fresh = calendar(today ?? householdToday())
            setMember('A')
            setCalendar(fresh)
            choose(0, fresh.todayIndex)
          }}
        >
          <RotateCcw size={15} />
          Reset sample
        </button>
      </footer>
    </>
  )
}
