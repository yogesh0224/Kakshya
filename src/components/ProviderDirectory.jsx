import { adminDate } from '../lib/adminDates'
import { useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { fetchAdminClasses } from '../lib/adminApi'
import { institutionReadinessFromGrant } from '../lib/institutionReadiness'
import AdminListState from './AdminListState'
import '../styles/ProviderDirectory.css'

export default function ProviderDirectory({ institutions = false, revision = 0 }) {
  const [params, update] = useSearchParams()
  const list = useRef(null)
  const directory = institutions ? 'institutions' : 'tutors'
  const query = params.get('q') || ''
  const focus = params.get('focus') || 'all'
  const sort = params.get('sort') || 'name'
  const page = Number(params.get('page')) || 1
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: [directory, query, focus, sort, page, revision],
    delayMs: query ? 200 : 0,
    fetchRecords: async () => {
      const data = await fetchAdminClasses({ directory, query, focus, sort, page, limit: 20 })
      if (data.directory !== directory) throw new Error('Directory unavailable. Check the server version.')
      return data
    },
  })
  function change(key, value) {
    const next = new URLSearchParams(params)
    next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    update(next, { replace: true })
    if (key === 'page') {
      list.current.focus({ preventScroll: true })
      list.current.scrollIntoView({ block: 'start' })
    }
  }
  function destination(key, id) {
    const next = new URLSearchParams(params)
    next.set(key, id)
    return '?' + next
  }
  const start = (payload.page - 1) * payload.limit
  const pages = Math.ceil(payload.count / payload.limit)
  const label = institutions ? 'Institution' : 'Tutor'
  return <section ref={list} tabIndex={-1} className="requests portfolios" aria-label={label + ' directory'}>
    <div className="request-tools">
      <label><Search size={16} aria-hidden="true" />
        <input type="search" maxLength={160} value={query} aria-label={institutions ? 'Find an institution' : 'Find a tutor'}
          placeholder={institutions ? 'Institution, teacher or class code' : 'Tutor, email or class code'}
          onChange={e => change('q', e.target.value)} />
      </label>
      <select aria-label={'Filter ' + directory} value={focus} onChange={e => change('focus', e.target.value)}>
        <option value="all">All {directory}</option>
        <option value="live">Live now</option>
        <option value="suspended">Suspended classes</option>
        <option value="empty">No classes</option>
        <option value="expiring">Plans ending within 30 days</option>
        <option value="attention">{institutions ? 'Needs attention' : 'Access off'}</option>
      </select>
      <select aria-label={'Sort ' + directory} value={sort} onChange={e => change('sort', e.target.value)}>
        <option value="name">Name A–Z</option>
        <option value="classes">Most classes</option>
        <option value="live">Most live</option>
      </select>
      {state === 'ready' && <span role="status">{pages > 1 && (start + 1) + '–' + (start + payload.results.length) + ' of '}
        {payload.count} {payload.count === 1 ? label.toLowerCase() : directory}</span>}
    </div>
    {state === 'ready' && payload.results.length ? <>
      <div className="portfolio-grid portfolio-head" aria-hidden="true">
        <span>{label}</span><span>{institutions ? 'Teachers' : 'Access'}</span><span>Classes</span>
        <span>Live</span><span>{institutions ? 'Institution status' : 'Suspended'}</span><span />
      </div>
      <ul>{payload.results.map(row => {
        const health = institutions ? institutionReadinessFromGrant({ ...row, teacher_count: row.teachers }, row.plan) : null
        const classes = destination(institutions ? 'org' : 'tutor', row.id)
        const manage = institutions ? destination('manage', row.id) : classes
        return <li className="portfolio-grid" key={row.id}>
          <div><strong>{row.name}</strong>
            {row.expiry && <small className="portfolio-warn">Plan ends {adminDate(row.expiry)}</small>}
            <small>{institutions ? [row.code, row.owner || row.contact].filter(Boolean).join(' · ') : row.contact}</small>
          </div>
          <span><b>{institutions ? 'Teachers' : 'Access'}</b>{institutions ? row.teachers : row.enabled ? 'Enabled' : 'Off'}</span>
          <span><b>Classes</b>{row.classes}</span>
          <span className={row.live ? 'portfolio-live' : ''}><b>Live</b>{row.live ? <Link to={classes} state={{ classFilter: 'live' }}
            aria-label={'View ' + row.live + ' live classes for ' + row.name}>{row.live}</Link> : 0}</span>
          <span className={health?.needsAttention || row.suspended ? 'portfolio-warn' : ''}>
            {institutions ? <>{health.problems[0] || health.accessLabel}
              {!!row.suspended && <small>{row.suspended} suspended</small>}</> : <><b>Suspended</b>{row.suspended}</>}
          </span>
          <div className="portfolio-actions">
            <Link to={classes} state={{ classFilter: 'all' }} aria-label={'View classes for ' + row.name}>Classes <ChevronRight size={15} /></Link>
            <Link to={manage} aria-label={'Manage ' + row.name}>Manage</Link>
          </div>
        </li>
      })}</ul>
      {pages > 1 && <nav className="request-pages" aria-label={label + ' pages'}>
        <button disabled={payload.page === 1} onClick={() => change('page', payload.page - 1)}><ChevronLeft size={16} /> Previous</button>
        <span>{payload.page} / {pages}</span>
        <button disabled={payload.page === pages} onClick={() => change('page', payload.page + 1)}>Next <ChevronRight size={16} /></button>
      </nav>}
    </> : <AdminListState state={state === 'ready' ? 'empty' : state} error={error}
      filtered={Boolean(query || focus !== 'all')} emptyTitle={'No ' + directory + ' yet'}
      onClear={() => update({}, { replace: true })} onRetry={reload} />}
  </section>
}
