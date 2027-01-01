import DailyBoardPin from "../components/DailyBoardPin"
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { requestKakshya } from '../lib/authenticateApi'
import { subscribeToAuthChanges, getAuthRevision } from '../lib/localAuth'
import '../styles/SectionPlanner.css'

export default function InstitutionRoutinePage() {
  const rev = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <Agenda key={rev} rev={rev} />
}
function Agenda({ rev }) {
  const [week, setWeek] = useState(0),
    [data, set] = useState(null)
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const { response, payload } = await requestKakshya('/api/institution-routine/?week=' + week, {
          expectedAuthRevision: rev,
        })
        if (live) set(response.ok ? payload : false)
      } catch {
        if (live) set(false)
      }
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      live = false
      window.removeEventListener('focus', load)
    }
  }, [week, rev])
  function move(n) {
    set(null)
    setWeek(week + n)
  }
  return (
    <WorkspaceShell>
      <div className="ui-container-reading ui-page app-page-enter">
        <h1 className="ui-page-title">Institution routine</h1>
        <section className="sp">
          <div className="sp-bar">
            <div className="sp-row">
              <button disabled={!week} onClick={() => move(-1)} aria-label="Previous week">
                <ChevronLeft />
              </button>
              <b>{week ? 'Week from ' + (data?.start || '…') : 'Next seven days'}</b>
              <button disabled={week >= 52} onClick={() => move(1)} aria-label="Next week">
                <ChevronRight />
              </button>
            </div>
            {data?.can_teach && <DailyBoardPin label="Daily PIN" compact />}
            <Link to="/notifications">Notifications</Link>
          </div>
          {data === null ? (
            <p>Loading routine…</p>
          ) : !data ? (
            <p role="alert">Could not load the routine. Refresh to retry.</p>
          ) : !data.lessons.length ? (
            <p>No scheduled lessons this week.</p>
          ) : (
            <div className="sp-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date · Kathmandu</th>
                    <th>Class</th>
                    <th>Teacher</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lessons.map((v, i) => (
                    <tr key={i}>
                      <td>
                        {v.date}
                        <br />
                        {v.start} – {v.end}
                      </td>
                      <td>
                        <b>{v.name}</b>
                        <br />
                        <small>{v.school}{v.room && ' · ' + v.room}</small>
                      </td>
                      <td>{v.cancel ? 'Cancelled' : v.teachers.join(', ') || 'Uncovered'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </WorkspaceShell>
  )
}
