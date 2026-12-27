import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { fetchInstitutionDetail } from '../lib/adminApi'
import { adminDate } from '../lib/adminDates'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import AdminListState from './AdminListState'

export default function InstitutionRoster({ id, role, revision, busy, removeTeacher, showClasses }) {
  const [q, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [focus, setFocus] = useState('all')
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: [id, role, q, page, focus, revision],
    delayMs: q ? 180 : 0,
    fetchRecords: () => fetchInstitutionDetail(id, { role, q, page, focus }),
  })
  const pages = Math.ceil(payload.count / payload.limit)
  return <section className="requests institution-roster" aria-label={role + ' roster'}>
    <div className="request-tools">
      <label><Search size={17} aria-hidden="true" />
        <input aria-label={'Search ' + role + 's'} type="search" placeholder="Name, username or email" maxLength={150}
          value={q} onChange={e => { setQuery(e.target.value); setPage(1) }} />
      </label>
      <select aria-label={'Filter ' + role + 's'} value={focus} onChange={e => { setFocus(e.target.value); setPage(1) }}>
        <option value="all">All {role}s</option>
        <option value="unassigned">No classes</option>
        <option value="disabled">Disabled accounts</option>
      </select>
      {state === 'ready' && <span role="status">{payload.count} {role}{payload.count === 1 ? '' : 's'}</span>}
    </div>
    {state === 'ready' && payload.results.length ? <>
      <ul>{payload.results.map(person => <li key={person.membership_id}>
        <div><Link to={'/staff-console-9f3c2a71/users/' + person.user_id}>{person.name}</Link>
          <small>{person.email || person.username}{!person.enabled && ' · Account disabled'}</small>
        </div>
        <small>Joined {adminDate(person.joined_at)}</small>
        {person.classes ? <button disabled={busy} onClick={() => showClasses(person)}
          aria-label={'View classes for ' + person.name}>{person.classes} {person.classes === 1 ? 'class' : 'classes'}</button>
          : <small>No classes</small>}
        {role === 'teacher' && <button type="button" className="roster-remove" disabled={busy}
          aria-label={'Remove ' + person.name} onClick={() => removeTeacher(person)}>Remove</button>}
      </li>)}</ul>
      {pages > 1 && <nav className="request-pages" aria-label={role + ' pages'}>
        <button disabled={payload.page === 1} onClick={() => setPage(payload.page - 1)}>Previous</button>
        <span>{payload.page} / {pages}</span>
        <button disabled={payload.page === pages} onClick={() => setPage(payload.page + 1)}>Next</button>
      </nav>}
    </> : <AdminListState state={state === 'ready' ? 'empty' : state} error={error} onRetry={reload}
      filtered={Boolean(q || focus !== 'all')} emptyTitle={'No ' + role + 's yet'}
      onClear={() => { setQuery(''); setFocus('all'); setPage(1) }} />}
  </section>
}
