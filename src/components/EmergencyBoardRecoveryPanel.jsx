import FeedbackToast from './FeedbackToast'
import { useEffect, useRef, useState } from 'react'
import { fetchEmergencyBoardLessons, recoverEmergencyBoardLesson } from '../lib/adminApi'

const reasons = [
  ['account_compromised', 'Account compromised'],
  ['security_incident', 'Security incident'],
  ['teacher_unavailable', 'Teacher unavailable'],
  ['other', 'Other documented incident'],
]
const button = 'focus-ring min-h-9 rounded-control border border-line px-3 text-[12px] font-semibold text-ink disabled:opacity-50'

export default function EmergencyBoardRecoveryPanel({ userId, disabled }) {
  const [lessons, setLessons] = useState(null)
  const [selected, setSelected] = useState('')
  const [reason, setReason] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const lock = useRef(false)
  const epoch = useRef(0)
  useEffect(() => () => { epoch.current += 1 }, [])
  const current = lessons?.find((lesson) => lesson.session_id === selected)

  async function load() {
    if (lock.current || disabled) return
    lock.current = true
    const ticket = ++epoch.current
    setBusy(true); setError(''); setNotice(''); setLessons(null)
    setSelected(''); setReason(''); setAcknowledged(false)
    try {
      const data = await fetchEmergencyBoardLessons(userId)
      if (ticket !== epoch.current) return
      if (data?.user_id !== userId || data.account_disabled !== true || !Array.isArray(data.lessons)) {
        setError('Account suspension or lesson list could not be verified. Refresh the account.'); return
      }
      setLessons(data.lessons)
    } catch (err) {
      if (ticket === epoch.current) setError(err.message || 'Could not load interrupted lessons.')
    } finally {
      if (ticket === epoch.current) { lock.current = false; setBusy(false) }
    }
  }
  async function recover(event) {
    event.preventDefault()
    if (disabled || lock.current || !current?.has_acknowledged_checkpoint ||
        !acknowledged || !reasons.some(([key]) => key === reason)) return
    lock.current = true
    const ticket = ++epoch.current
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await recoverEmergencyBoardLesson(selected, reason)
      if (ticket !== epoch.current) return
      if (result?.saved !== true || result.checkpoint_only !== true || !result.memory_id) {
        setError('Recovery receipt could not be verified. Refresh before retrying.'); setLessons(null); return
      }
      setLessons((rows) => rows.filter((lesson) => lesson.session_id !== selected))
      setSelected(''); setReason(''); setAcknowledged(false)
      setNotice('Last acknowledged checkpoint saved to Class Memory. Account remains suspended.')
    } catch (err) {
      if (ticket === epoch.current) { setError(err.message || 'Recovery failed. Refresh before retrying.'); setLessons(null) }
    } finally {
      if (ticket === epoch.current) { lock.current = false; setBusy(false) }
    }
  }
  return <section className="space-y-3 rounded-[14px] border border-line bg-white p-5 shadow-panel" aria-label="Emergency board recovery">
    <h2 className="text-[15px] font-semibold text-ink">Emergency board recovery</h2>
    <p className="text-[12px] leading-5 text-muted">Finalize the last server-acknowledged checkpoint of a suspended teacher only. This cannot restore their access or recover unsent ink. The action is audited.</p>
    <button type="button" className={button} disabled={disabled || busy} onClick={load}>{busy ? 'Working…' : 'Check interrupted lessons'}</button>
    {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
    {notice && <FeedbackToast message={notice} onDismiss={() => setNotice('')} />}
    {lessons?.length === 0 && <p className="text-[12px] text-muted">No verified unfinished board lessons found in this result.</p>}
    {lessons?.length > 0 && <form className="space-y-3" onSubmit={recover}>
      <label className="block"><span className="ui-field-label">Interrupted lesson</span>
        <select className="ui-control ui-control-md w-full" disabled={disabled || busy} required value={selected} onChange={(e) => { setSelected(e.target.value); setAcknowledged(false); setReason('') }}>
          <option value="">Select lesson</option>
          {lessons.map((lesson) => <option key={lesson.session_id} value={lesson.session_id}>{lesson.class_name || lesson.classroom_id} · {new Date(lesson.started_at).toLocaleString()}</option>)}
        </select>
      </label>
      {current && !current.has_acknowledged_checkpoint && <p role="alert" className="text-[12px] text-danger">No acknowledged checkpoint is available. Do not mark this lesson as recovered.</p>}
      <label className="block"><span className="ui-field-label">Recovery reason</span>
        <select className="ui-control ui-control-md w-full" disabled={disabled || busy} value={reason} required onChange={(e) => { setReason(e.target.value); setAcknowledged(false) }}>
          <option value="">Choose reason</option>
          {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="flex items-start gap-2 text-[12px] text-ink"><input type="checkbox" className="mt-1" disabled={disabled || busy} checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)}/>
        I confirm that only the last acknowledged checkpoint will be committed. Unsent board edits cannot be recovered.</label>
      <button className={button} type="submit" disabled={disabled || busy || !current?.has_acknowledged_checkpoint || !reason || !acknowledged}>Commit recovered checkpoint</button>
    </form>}
  </section>
}
