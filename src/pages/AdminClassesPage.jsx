import { useLocation } from 'react-router-dom'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { useState } from 'react'
import { Radio, Search, ShieldAlert } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import AdminListState from '../components/AdminListState'
import { useAdminDirectory } from '../lib/useAdminDirectory'
import { describeAdminImpact } from '../lib/adminImpactReview'
import { fetchAdminClasses, moderateAdminClass } from '../lib/adminApi'

function formatDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

function statusTone(value) {
  if (value === 'suspended') return 'bg-danger-soft text-danger'
  if (value === 'archived') return 'bg-[#EEF1F5] text-[#526077]'
  return 'bg-success-soft text-success-strong'
}

function AdminClassesPage() {
  const { state: routeState } = useLocation()
  const [query, setQuery] = useState(() => routeState?.classCode || '')
  const [actionError, setActionError] = useState('')
  const [moderationTarget, setModerationTarget] = useState(null)
  const [moderationStatus, setModerationStatus] = useState('suspended')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const { payload, state, error, reload } = useAdminDirectory({
    queryKey: query,
    delayMs: 220,
    fetchRecords: () => fetchAdminClasses({ query }),
  })
  const filtered = Boolean(query.trim())

  function openModeration(item) {
    setModerationTarget(item)
    setModerationStatus(item.operational_status === 'active' ? 'suspended' : 'active')
    setReason('')
    setActionError('')
  }

  async function applyModeration(event) {
    event.preventDefault()
    if (busy || !moderationTarget || !reason.trim()) return
    if (!await confirmAction(describeAdminImpact('class-moderation', {
      subject: moderationTarget.name,
      before: moderationTarget.operational_status,
      after: moderationStatus,
    }))) return
    setBusy(true)
    setActionError('')
    try {
      await moderateAdminClass(
        moderationTarget.id,
        moderationStatus,
        reason.trim(),
      )
      reload()
      setModerationTarget(null)
      setReason('')
    } catch (err) {
      setActionError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminShell
      title="Classes"
      description="Platform-level oversight and audited intervention controls. Suspension freezes teacher changes and live teaching without deleting class data."
    >
      {moderationTarget ? (
        <section className="mb-4 rounded-[14px] border border-attention/25 bg-white p-4 shadow-panel">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[9px] bg-attention-soft text-attention-strong">
              <ShieldAlert size={17} strokeWidth={1.8} />
            </span>
            <form onSubmit={applyModeration} className="min-w-0 flex-1">
              <div>
                <h2 className="text-[14px] font-semibold text-ink">Intervene in {moderationTarget.name}</h2>
                <p className="mt-0.5 text-[11px] text-muted">
                  Current status: {moderationTarget.operational_status}. Any active live session is ended when suspending or archiving.
                </p>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-[190px_minmax(0,1fr)]">
                <select
                  value={moderationStatus}
                  onChange={(event) => setModerationStatus(event.target.value)}
                  className="ui-control ui-control-md focus-ring w-full"
                >
                  <option value="active">Active / restore</option>
                  <option value="suspended">Suspended</option>
                  <option value="archived">Archived</option>
                </select>
                <textarea
                  value={reason}
                  onChange={(event) => { setReason(event.target.value); setActionError('') }}
                  required
                  maxLength={5000}
                  rows={3}
                  placeholder="Required: explain why this intervention or restoration is being made."
                  className="focus-ring w-full resize-y rounded-control border border-line bg-white px-3 py-2 text-[11px] leading-5 text-ink outline-none"
                />
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  type="submit"
                  disabled={busy || !reason.trim() || moderationStatus === moderationTarget.operational_status}
                  className="focus-ring h-9 rounded-control bg-brand px-3 text-[11px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50"
                >
                  {busy ? 'Applying…' : 'Apply intervention'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModerationTarget(null)
                    setReason('')
                  }}
                  className="focus-ring h-9 rounded-control border border-line bg-white px-3 text-[11px] font-semibold text-[#42516A] hover:bg-subtle"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </section>
      ) : null}

      <section className="rounded-[14px] border border-line bg-white shadow-panel">
        <div className="border-b border-line p-4">
          <label className="relative block max-w-[520px]">
            <Search size={15.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => { setQuery(event.target.value); setModerationTarget(null) }}
              aria-label="Search classes"
              placeholder="Search class, subject, code, institution or teacher"
              className="focus-ring h-10 w-full rounded-control border border-line bg-white pl-9 pr-3 text-[12px] text-ink outline-none"
            />
          </label>
        </div>

        {actionError ? <FeedbackToast message={actionError} tone="error" onDismiss={() => setActionError('')} /> : null}

        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <p className="text-[11px] font-medium text-muted">{state === 'ready' ? payload.count + ' classes' : state === 'error' ? 'Class count unavailable' : 'Checking classes…'}</p>
          <p className="text-[10px] text-muted">Interventions are recorded in the audit log</p>
        </div>

        {state === 'ready' && payload.results.length > 0 ? (
        <div className="overflow-x-auto">
          <table role="table" className="staff-records min-w-[1180px] w-full text-left">
            <thead role="rowgroup" className="bg-[#F8FAFD] text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
              <tr role="row">
                <th role="columnheader" scope="col" className="px-4 py-2.5">Class</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Status</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Owner</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Members</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Learning context</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Teaching activity</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-line">
              {payload.results.map((item) => (
                <tr role="row" key={item.id}>
                  <td role="cell" data-label="Class" className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <p className="text-[13px] font-semibold text-ink">{item.name}</p>
                      {item.active_session_count ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-1 text-[11px] font-semibold text-success-strong">
                          <Radio size={10} /> Live
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted">{item.subject || 'No subject'} · {item.class_code}</p>
                    {item.institution ? <p className="mt-0.5 text-[11px] text-muted">{item.institution}</p> : null}
                  </td>
                  <td role="cell" data-label="Status" className="px-4 py-3">
                    <span className={'rounded-full px-2 py-1 text-[11px] font-semibold capitalize ' + statusTone(item.operational_status)}>
                      {item.operational_status}
                    </span>
                    {item.moderation_reason ? (
                      <p className="mt-1 max-w-[220px] text-[11px] leading-4 text-muted">{item.moderation_reason}</p>
                    ) : null}
                  </td>
                  <td role="cell" data-label="Owner" className="px-4 py-3">
                    <p className="text-[12px] font-medium text-[#42516A]">{item.created_by.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{item.created_by.email}</p>
                  </td>
                  <td role="cell" data-label="Members" className="px-4 py-3 text-[12px] text-[#42516A]">
                    <p>{item.student_count} {item.student_count === 1 ? 'student' : 'students'}</p>
                    <p className="mt-0.5 text-muted">{item.teacher_count} {item.teacher_count === 1 ? 'teacher' : 'teachers'}</p>
                  </td>
                  <td role="cell" data-label="Learning context" className="px-4 py-3 text-[12px] text-[#42516A]">
                    <p>{item.resource_count} {item.resource_count === 1 ? 'resource' : 'resources'}</p>
                    <p className="mt-0.5 text-muted">{item.memory_count} {item.memory_count === 1 ? 'memory' : 'memories'}</p>
                  </td>
                  <td role="cell" data-label="Teaching activity" className="px-4 py-3 text-[12px] text-[#42516A]">
                    <p>{item.session_count} {item.session_count === 1 ? 'session' : 'sessions'}</p>
                    <p className="mt-0.5 text-muted">Latest: {formatDate(item.latest_session_started_at)}</p>
                  </td>
                  <td role="cell" data-label="Action" className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openModeration(item)}
                      className="focus-ring min-h-9 rounded-control border border-line bg-white px-2.5 text-[11px] font-semibold text-brand hover:bg-brand-soft"
                    >
                      Moderate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        ) : (
          <AdminListState state={state === 'ready' ? 'empty' : state}
            error={error} filtered={filtered} filteredTitle="No matching classes"
            emptyTitle="No classes yet"
            emptyDescription="Classes created by teachers will appear here."
            onRetry={reload} onClear={() => setQuery('')} />
        )}
      </section>
    </AdminShell>
  )
}

export default AdminClassesPage
