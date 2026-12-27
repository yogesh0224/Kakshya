import { adminDate, adminDay, endOfAdminDay } from '../lib/adminDates'
import FeedbackToast from '../components/FeedbackToast'
import { confirmAction } from '../lib/feedback.js'
import { getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { useSyncExternalStore, useEffect, useState } from 'react'
import { Building2, CreditCard, Plus, UserPlus, X } from 'lucide-react'
import AdminShell from '../components/AdminShell'
import { describeAdminImpact } from '../lib/adminImpactReview'
import {
  addInstitutionTeacher,
  createAdminInstitution,
  createAdminSubscription,
  fetchAdminInstitutions,
  fetchAdminSubscriptions,
  fetchAdminUsers,
  removeInstitutionTeacher,
  updateAdminInstitution,
  updateAdminSubscription,
} from '../lib/adminApi'

const statusOptions = ['trialing', 'active', 'paused', 'canceled', 'expired']

function readable(value) {
  return String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function AdminSubscriptionsLegacyPage() {
  const revision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  return <Panel key={revision} />
}

function Panel() {
  const [institutions, setInstitutions] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [users, setUsers] = useState([])
  const [institutionForm, setInstitutionForm] = useState({ name: '', code: '', contact_email: '' })
  const [subscriptionForm, setSubscriptionForm] = useState({
    target_type: 'user',
    target_id: '',
    plan: 'teacher_monthly',
    status: 'active',
    teacher_seats: 1,
    ends_at: '',
    notes: '',
  })
  const [teacherIdentifiers, setTeacherIdentifiers] = useState({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')

  const [loadState, setLoadState] = useState('loading')
  const [partial, setPartial] = useState(false)
  async function load() {
    setLoadState('loading')
    setError('')
    try {
      const [institutionPayload, subscriptionPayload, userPayload] = await Promise.all([
        fetchAdminInstitutions(),
        fetchAdminSubscriptions(),
        fetchAdminUsers(),
      ])
      setPartial([institutionPayload, subscriptionPayload, userPayload].some(data => data.count > data.results.length))
      setInstitutions(institutionPayload.results)
      setLoadState('ready')
      setSubscriptions(subscriptionPayload.results || [])
      setUsers((userPayload.results || []).filter((item) => !item.is_staff))
      setError('')
    } catch (err) {
      setLoadState('error')
      setError(err.message)
    }
  }

  useEffect(() => {
    load()
  }, [])

  useEffect(() => {
    setSubscriptionForm((current) => ({
      ...current,
      target_id: '',
      plan: current.target_type === 'institution' ? 'institution' : 'teacher_monthly',
      teacher_seats: current.target_type === 'institution' ? Math.max(Number(current.teacher_seats) || 1, 1) : 1,
    }))
  }, [subscriptionForm.target_type])

  async function createInstitution(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      await createAdminInstitution(institutionForm)
      setInstitutionForm({ name: '', code: '', contact_email: '' })
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function createSubscription(event) {
    event.preventDefault()
    if (busy || !subscriptionForm.target_id) return
    const target = (subscriptionForm.target_type === 'institution' ? institutions : users)
      .find((item) => String(item.id) === String(subscriptionForm.target_id))
    if (!await confirmAction(describeAdminImpact('create-subscription', {
      subject: target?.name || target?.username || 'the selected account',
      after: subscriptionForm.plan,
    }))) return
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      await createAdminSubscription({
        ...subscriptionForm,
        teacher_seats: Number(subscriptionForm.teacher_seats) || 1,
        ...(subscriptionForm.ends_at
          ? { ends_at: endOfAdminDay(subscriptionForm.ends_at) }
          : {}),
      })
      setSubscriptionForm((current) => ({
        ...current,
        target_id: '',
        ends_at: '',
        notes: '',
      }))
      await load()
      setSuccess('Subscription created.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function addTeacher(institution) {
    const identifier = (teacherIdentifiers[institution.id] || '').trim()
    if (busy || !identifier) return
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      await addInstitutionTeacher(institution.id, identifier)
      setSuccess('Teacher added to the institution roster.')
      setTeacherIdentifiers((current) => ({ ...current, [institution.id]: '' }))
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function removeTeacher(institutionId, membershipId) {
    if (busy) return
    if (!await confirmAction('Remove this teacher from the institution? Their institution-sponsored teaching access may change. The membership record will be updated.')) return
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      await removeInstitutionTeacher(institutionId, membershipId)
      await load()
      setSuccess('Teacher removed.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function changeSubscription(item, patch) {
    if (busy) return
    const field = Object.keys(patch)[0]
    if (!field || String(item[field] ?? '') === String(patch[field] ?? '')) return
    const nextStatus = patch.status
    if (nextStatus && nextStatus !== item.status &&
      !await confirmAction(`Change subscription for ${item.target?.name || item.target?.username || 'this account'} from ${item.status} to ${nextStatus}? Pausing, canceling or expiring a subscription can remove teaching privileges. Continue?`)) return
    if (patch.teacher_seats !== undefined && Number(patch.teacher_seats) < Number(item.teacher_seats) &&
      !await confirmAction('Reduce teacher seat capacity? Existing institution teachers may lose covered seats. Continue?')) return
    if (nextStatus === undefined && (patch.teacher_seats === undefined ||
      Number(patch.teacher_seats) >= Number(item.teacher_seats)) &&
      !await confirmAction(describeAdminImpact('subscription-update', {
        subject: item.target?.name || item.target?.username || 'this subscription',
        field, before: item[field], after: patch[field],
      }))) return
    setBusy(true)
    setSuccess('')
    setError('')
    try {
      await updateAdminSubscription(item.id, patch)
      await load()
      setSuccess('Subscription updated.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AdminShell
      title="Manual tools"
      description="Manual creation skips representative review and does not assign an owner."
    >
      {loadState === 'loading' ? <p role="status" className="admin-message">Loading records…</p>
        : loadState === 'error' ? (
          <div role="alert" className="admin-message">{error} <button className="admin-link" onClick={load}>Retry</button></div>
        ) : <>
      {partial && <p className="admin-message">Only a subset of accounts, institutions or subscriptions is available here.</p>}
      {error && <FeedbackToast tone="error" message={error} onDismiss={() => setError('')} />}
      {success && !error && <FeedbackToast message={success} onDismiss={() => setSuccess('')} />}

      <details className="mt-5 rounded-[14px] border border-line bg-white p-4">
        <summary className="focus-ring cursor-pointer text-[13px] font-semibold text-ink">
          Advanced: manually create institution or subscription records
        </summary>
        <div className="mt-4 grid gap-4 xl:grid-cols-2 xl:items-start">
        <section className="rounded-[14px] border border-line bg-white p-5">
          <div className="flex items-center gap-2">
            <Building2 size={17} className="text-brand" />
            <h2 className="text-[15px] font-semibold text-ink">Create institution</h2>
          </div>
          <form onSubmit={createInstitution} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="admin-field">Institution name
              <input
              value={institutionForm.name}
              onChange={(event) => setInstitutionForm((current) => ({ ...current, name: event.target.value }))}
              required

              className="ui-control ui-control-md focus-ring w-full"
            />
            </label>
            <label className="admin-field">Code (optional)
              <input
              value={institutionForm.code}
              onChange={(event) => setInstitutionForm((current) => ({ ...current, code: event.target.value }))}

              className="ui-control ui-control-md focus-ring w-full"
            />
            </label>
            <label className="admin-field sm:col-span-2">Contact email
              <input
              type="email"
              value={institutionForm.contact_email}
              onChange={(event) => setInstitutionForm((current) => ({ ...current, contact_email: event.target.value }))}

              className="ui-control ui-control-md focus-ring w-full"
            />
            </label>
            <button
              type="submit"
              disabled={busy || !institutionForm.name.trim()}
              className="focus-ring inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50"
            >
              <Plus size={14} /> Add institution
            </button>
          </form>
        </section>

        <section className="rounded-[14px] border border-line bg-white p-5">
          <div className="flex items-center gap-2">
            <CreditCard size={17} className="text-brand" />
            <h2 className="text-[15px] font-semibold text-ink">Create subscription</h2>
          </div>
          <form onSubmit={createSubscription} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="admin-field">Account type
              <select
              value={subscriptionForm.target_type}
              onChange={(event) => setSubscriptionForm((current) => ({ ...current, target_type: event.target.value }))}
              className="ui-control ui-control-md focus-ring w-full"
            >
              <option value="user">Independent teacher</option>
              <option value="institution">Institution</option>
            </select>
            </label>
            <label className="admin-field">Account or institution
              <select
              value={subscriptionForm.target_id}
              onChange={(event) => setSubscriptionForm((current) => ({ ...current, target_id: event.target.value }))}
              required
              className="ui-control ui-control-md focus-ring w-full"
            >
              <option value="">Choose target</option>
              {subscriptionForm.target_type === 'institution'
                ? institutions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)
                : users.map((item) => <option key={item.id} value={item.id}>{item.name || item.username} · {item.email || item.username}</option>)}
            </select>
            </label>
            <label className="admin-field">Plan
              <select
              value={subscriptionForm.plan}
              onChange={(event) => setSubscriptionForm((current) => ({ ...current, plan: event.target.value }))}
              className="ui-control ui-control-md focus-ring w-full"
            >
              <option value="pilot">Pilot</option>
              <option value="teacher_monthly">Teacher monthly</option>
              <option value="teacher_annual">Teacher annual</option>
              <option value="institution">Institution</option>
            </select>
            </label>
            <label className="admin-field">Status
              <select
              value={subscriptionForm.status}
              onChange={(event) => setSubscriptionForm((current) => ({ ...current, status: event.target.value }))}
              className="ui-control ui-control-md focus-ring w-full"
            >
              {statusOptions.map((item) => <option key={item} value={item}>{readable(item)}</option>)}
            </select>
            </label>
            {subscriptionForm.target_type === 'institution' ? (
              <label className="admin-field">Teacher seats
              <input
                type="number"
                min="1"
                value={subscriptionForm.teacher_seats}
                onChange={(event) => setSubscriptionForm((current) => ({ ...current, teacher_seats: event.target.value }))}
                className="ui-control ui-control-md focus-ring w-full"

              />
            </label>
            ) : null}
            <label className="admin-field">End date (Nepal time)
              <input
              type="date"
              value={subscriptionForm.ends_at}
              onChange={(event) => setSubscriptionForm((current) => ({ ...current, ends_at: event.target.value }))}
              className="ui-control ui-control-md focus-ring w-full"
            />
            </label>
            <label className="admin-field sm:col-span-2">Internal notes
              <textarea
              rows={2}
              value={subscriptionForm.notes}
              onChange={(event) => setSubscriptionForm((current) => ({ ...current, notes: event.target.value }))}

              className="focus-ring rounded-control border border-line bg-white px-3 py-2 text-[13px] text-ink outline-none"
            />
            </label>
            <button
              type="submit"
              disabled={busy || !subscriptionForm.target_id}
              className="focus-ring inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-strong disabled:opacity-50"
            >
              <Plus size={14} /> Create subscription
            </button>
          </form>
        </section>
        </div>
      </details>

      <section className="mt-4 overflow-hidden rounded-[14px] border border-line bg-white">
        <div className="border-b border-line px-4 py-3.5">
          <h2 className="text-[15px] font-semibold text-ink">Institutions</h2>
          <p className="text-[13px] text-muted">Teacher roster and seat limits.</p>
        </div>
        {institutions.length ? (
          <div className="divide-y divide-line">
            {institutions.map((institution) => (
              <article key={institution.id} className="p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[13px] font-semibold text-ink">{institution.name}</h3>
                      <span className={'rounded-full px-2 py-1 text-[12px] font-semibold ' + (institution.active ? 'bg-success-soft text-success-strong' : 'bg-danger-soft text-danger')}>
                        {institution.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-muted">{institution.code} · {institution.contact_email || 'No contact email'}</p>
                    <p className="mt-1 text-[13px] text-[#42516A]">
                      {institution.teacher_count} teacher{institution.teacher_count === 1 ? '' : 's'}
                      {institution.current_subscription ? ' · ' + institution.current_subscription.teacher_seats + ' seats · ' + readable(institution.current_subscription.status) : ' · No active subscription'}
                    </p>

                    {institution.teachers.length ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {institution.teachers.map((teacher) => (
                          <span key={teacher.membership_id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-[#F8FAFD] px-2.5 py-1 text-[12px] text-[#42516A]">
                            {teacher.name || teacher.username}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => removeTeacher(institution.id, teacher.membership_id)}
                              aria-label={'Remove ' + (teacher.name || teacher.username)}
                              className="text-muted hover:text-danger"
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="admin-roster flex w-full shrink-0 gap-2 lg:w-[360px]">
                    <input
                      value={teacherIdentifiers[institution.id] || ''}
                      onChange={(event) => setTeacherIdentifiers((current) => ({ ...current, [institution.id]: event.target.value }))}
                      aria-label={'Teacher email or username for ' + institution.name}
                      placeholder="Email or username"
                      className="ui-control min-h-10 min-w-0 flex-1 focus-ring"
                    />
                    <button
                      type="button"
                      disabled={busy || !(teacherIdentifiers[institution.id] || '').trim()}
                      onClick={() => addTeacher(institution)}
                      className="focus-ring inline-flex min-h-10 items-center gap-1 rounded-control border border-line bg-white px-2.5 text-[12px] font-semibold text-brand hover:bg-brand-soft disabled:opacity-50"
                    >
                      <UserPlus size={13} /> Add
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (busy || !await confirmAction(describeAdminImpact('institution-status', {
                          subject: institution.name,
                          after: institution.active ? 'paused' : 'active',
                        }))) return
                        setBusy(true)
                        setSuccess('')
                        setError('')
                        try {
                          await updateAdminInstitution(institution.id, { active: !institution.active })
                          await load()
                          setSuccess('Institution status updated.')
                        } catch (err) {
                          setError(err.message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                      className="focus-ring min-h-10 rounded-control border border-line bg-white px-2.5 text-[12px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50"
                    >
                      {institution.active ? 'Pause' : 'Activate'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="px-4 py-8 text-[12px] text-muted">No institutions yet.</div>
        )}
      </section>

      <section className="mt-4 overflow-hidden rounded-[14px] border border-line bg-white">
        <div className="border-b border-line px-4 py-3.5">
          <h2 className="text-[15px] font-semibold text-ink">Subscriptions</h2>
          <p className="text-[13px] text-muted">Teaching access is managed in Accounts. Dates use Nepal time.</p>
        </div>
        <div className="overflow-x-auto">
          <table role="table" className="staff-records min-w-[900px] w-full text-left">
            <thead role="rowgroup" className="bg-[#F8FAFD] text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">
              <tr role="row">
                <th role="columnheader" scope="col" className="px-4 py-2.5">Target</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Plan</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Status</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Seats</th>
                <th role="columnheader" scope="col" className="px-4 py-2.5">Period</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="divide-y divide-line">
              {subscriptions.map((item) => (
                <tr role="row" key={item.id}>
                  <td role="cell" data-label="Target" className="px-4 py-3">
                    <p className="text-[13px] font-semibold text-ink">{item.target.name || item.target.username}</p>
                    <p className="mt-0.5 text-[13px] text-muted">{item.target_type}</p>
                  </td>
                  <td role="cell" data-label="Plan" className="px-4 py-3">
                    <select
                      value={item.plan}
                      aria-label={'Plan for ' + (item.target.name || item.target.username)}
                      disabled={busy}
                      onChange={(event) => changeSubscription(item, { plan: event.target.value })}
                      className="focus-ring min-h-10 rounded-control border border-line bg-white px-2 text-[13px] text-[#42516A]"
                    >
                      <option value="pilot">Pilot</option>
                      <option value="teacher_monthly">Teacher monthly</option>
                      <option value="teacher_annual">Teacher annual</option>
                      <option value="institution">Institution</option>
                    </select>
                  </td>
                  <td role="cell" data-label="Status" className="px-4 py-3">
                    <select
                      value={item.status}
                      aria-label={'Status for ' + (item.target.name || item.target.username)}
                      disabled={busy}
                      onChange={(event) => changeSubscription(item, { status: event.target.value })}
                      className="focus-ring min-h-10 rounded-control border border-line bg-white px-2 text-[13px] text-[#42516A]"
                    >
                      {statusOptions.map((value) => <option key={value} value={value}>{readable(value)}</option>)}
                    </select>
                  </td>
                  <td role="cell" data-label="Seats" className="px-4 py-3">
                    {item.target_type === 'institution' ? (
                      <input
                        key={item.id + '-seats-' + item.teacher_seats}
                      aria-label={'Seats for ' + (item.target.name || item.target.username)} disabled={busy}
                        type="number"
                        min="1"
                        defaultValue={item.teacher_seats}
                        onBlur={(event) => {
                          const nextSeats = Number(event.target.value)
                          event.currentTarget.value = String(item.teacher_seats)
                          if (nextSeats >= 1 && nextSeats !== item.teacher_seats) void changeSubscription(item, { teacher_seats: nextSeats })
                        }}
                        className="focus-ring min-h-10 w-20 rounded-control border border-line bg-white px-2 text-[13px] text-[#42516A]"
                      />
                    ) : (
                      <span className="text-[12px] text-muted">1</span>
                    )}
                  </td>
                  <td role="cell" data-label="Period" className="px-4 py-3 text-[13px] text-muted">
                    <p>Started {adminDate(item.starts_at)}</p>
                    <input
                      key={item.id + '-ends-' + item.ends_at}
                      aria-label={'End date for ' + (item.target.name || item.target.username)} disabled={busy}
                      type="date"
                      defaultValue={adminDay(item.ends_at)}
                      onBlur={(event) => {
                        const value = event.target.value
                        const nextValue = value ? endOfAdminDay(value) : ''
                        const currentValue = adminDay(item.ends_at)
                        event.currentTarget.value = currentValue
                        if (value !== currentValue) void changeSubscription(item, { ends_at: nextValue })
                      }}
                      className="focus-ring mt-1 h-8 rounded-control border border-line bg-white px-2 text-[13px] text-[#42516A]"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!subscriptions.length ? <div className="px-4 py-8 text-[12px] text-muted">No managed subscriptions yet.</div> : null}
      </section>
      </>}
    </AdminShell>
  )
}

export default AdminSubscriptionsLegacyPage
