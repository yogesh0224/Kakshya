import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Check, Clock3, GraduationCap, Loader2,
  LockKeyhole, ShieldCheck, XCircle,
} from 'lucide-react'
import BrandMark from '../components/BrandMark'
import { approveShiftChallenge, nepalTime, previewShiftChallenge } from '../lib/classroomAccessApi'
import { getAuthRevision, getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { approvalPreviewValid, verifiedShiftApprovalReceipt } from '../lib/teacherWorkspaceState'

export default function ClassShiftApprovalPage() {
  // QR secrets are never persisted in localStorage, included in analytics, or
  // intentionally kept in address history after arrival on the approval screen.
  const [challenge] = useState(() => new URLSearchParams(window.location.search).get('challenge') || '')
  const [preview, setPreview] = useState(null)
  const [pending, setPending] = useState(true)
  const [approving, setApproving] = useState(false)
  const [error, setError] = useState('')
  const [approved, setApproved] = useState(false)
  const teacher = getAuthSession()
  const account = useRef(teacher?.userId || '')
  const authRevision = useRef(getAuthRevision())
  const isCurrentAccount = () => getAuthRevision() === authRevision.current && getAuthSession()?.userId === account.current && getAuthSession()?.authSource === 'django'
  const version = useRef(0)
  const lock = useRef(false)
  const [identityChanged, setIdentityChanged] = useState(false)
  const [clock, setClock] = useState(Date.now())
  const [retry, setRetry] = useState(0)
  const [attempted, setAttempted] = useState(false)
  const expired = Boolean(preview && Date.parse(preview.expires_at) <= clock)
  useLayoutEffect(() => {
    const unsubscribe = subscribeToAuthChanges(() => {
      if (isCurrentAccount()) return
      version.current += 1; lock.current = false
      setIdentityChanged(true); setPreview(null); setApproved(false); setPending(false); setApproving(false)
      setError('Account changed. Scan a fresh classroom QR with your own account.')
    })
    return () => { version.current += 1; unsubscribe() }
  }, [])
  useEffect(() => {
    const tick = () => setClock(Date.now())
    const timer = window.setInterval(tick,1000)
    window.addEventListener('focus',tick)
    return () => { window.clearInterval(timer); window.removeEventListener('focus',tick) }
  }, [])

  useEffect(() => {
    if (identityChanged) return undefined
    if (challenge) {
      window.history.replaceState(window.history.state, '', '/classroom/activate')
    }
    if (!challenge) { setPending(false); setError('No activation code was provided. Scan a fresh QR code on the class board.'); return undefined }
    if (teacher?.authSource !== 'django') {
      setPending(false); setError('Use your personal Kakshya account to approve a shift. Browser-local demonstration accounts cannot authorize a class board.')
      return undefined
    }
    let active = true
    const ticket = ++version.current
    setPreview(null); setPending(true); setError('')
    previewShiftChallenge(challenge, authRevision.current).then((result) => {
      if (!active || ticket !== version.current || !isCurrentAccount()) return
      setPending(false); setClock(Date.now())
      if (result.ok && approvalPreviewValid(result.data) && result.data.teacher_id === account.current) setPreview(result.data)
      else setError(result.error || 'Opening code expired or could not be verified. Scan a fresh QR on the board.')
    })
    return () => { active = false }
  }, [challenge, teacher?.userId, teacher?.authSource, identityChanged, retry])

  async function approve() {
    if (lock.current || approving || approved || attempted || identityChanged || !approvalPreviewValid(preview) || preview.teacher_id !== account.current || !isCurrentAccount()) return
    lock.current = true
    const ticket = ++version.current
    setAttempted(true); setApproving(true); setError('')
    const result = await approveShiftChallenge(challenge, authRevision.current)
    if (ticket !== version.current || !isCurrentAccount()) return
    lock.current = false; setApproving(false)
    if (!result.ok || !verifiedShiftApprovalReceipt(result.data, preview, account.current)) {
      setError((result.error || 'Could not verify approval.') + ' Check the board before trying again. If it is still waiting, scan a fresh QR.'); return
    }
    setApproved(true)
  }

  return <div className="min-h-screen bg-[#F6F8FC] px-4 pb-16 pt-5 text-[#15263F] sm:px-6">
    <div className="mx-auto max-w-[520px]">
      <div className="flex items-center justify-between gap-3">
        <Link to="/app" aria-label="Back to Kakshya workspace" className="focus-ring rounded-lg"><BrandMark/></Link>
        <span className="rounded-full border border-[#D9E4F2] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#61768F]">Personal teacher approval</span>
      </div>
      <main className="mt-6 overflow-hidden rounded-[27px] border border-[#DEE8F4] bg-white shadow-[0_22px_70px_rgba(27,67,115,0.07)] sm:mt-8">
        <div className="bg-gradient-to-br from-[#173D75] via-[#15478B] to-[#2463B1] px-7 py-8 text-white sm:px-9 sm:py-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#DAE9FF]"><ShieldCheck size={14}/> Authenticated approval</span>
          <h1 className="mt-5 text-[29px] font-extrabold tracking-[-0.045em] sm:text-[33px]">{approved ? (preview?.board_transfer ? 'Board transfer approved.' : 'Shift is open.') : (preview?.board_transfer ? 'Move this class to a different board?' : 'Open today’s class shift?')}</h1>
          <p className="mt-2 max-w-[380px] text-[13px] leading-6 text-[#CDDEF5]">
            {approved ? 'Return to the board and enter your own daily PIN to start your teaching turn.' : preview?.board_transfer
              ? 'This shift is already open on a previous board session. Confirm its new physical board before authorizing the transfer.'
              : 'Confirm the classroom and shift before authorizing this shared board.'}
          </p>
        </div>

        <div className="px-7 py-7 sm:px-9 sm:py-9">
          {pending && <div role="status" className="flex items-center gap-3 py-9 text-[13px] text-muted"><Loader2 className="animate-spin" size={19}/> Verifying your assignment and one-time code…</div>}
          {approved && <div role="status" className="mb-6 flex items-center gap-3 rounded-2xl border border-[#CDE9D7] bg-[#EFFBF3] p-4 text-[13px] font-semibold text-[#177647]"><Check size={20}/> Approved. Check the board, then enter your own daily PIN. Approval has not started a lesson.</div>}
          {error && <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl border border-[#F2D0CD] bg-[#FFF7F6] p-4 text-[12px] leading-6 text-[#943E39]"><XCircle size={19} className="mt-1 shrink-0"/>{error}</div>}
          {!pending && !preview && !identityChanged && challenge && !attempted && teacher?.authSource === 'django' && <button type="button" onClick={() => setRetry(n => n+1)} className="focus-ring min-h-11 rounded-lg border border-line px-4 text-[13px] font-semibold text-brand">Check code again</button>}
          {preview && <div>
            <div className="flex items-center gap-3 border-b border-[#EBF0F6] pb-5">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#EAF2FF] text-[#3266AB]"><GraduationCap size={23}/></div>
              <div className="min-w-0"><p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A9AAD]">{preview.institution_name}</p><h2 className="mt-0.5 break-words text-[18px] font-extrabold tracking-tight">{preview.class_name}</h2></div>
            </div>
            <dl className="mt-5 space-y-4">
              <div className="flex items-center justify-between gap-4"><dt className="text-[12px] text-muted">Shift</dt><dd className="text-right text-[13px] font-bold">{preview.shift_label}</dd></div>
              <div className="flex items-center justify-between gap-4"><dt className="text-[12px] text-muted">Target board</dt><dd className="text-right text-[13px] font-bold">{preview.target_board || 'Classroom board'}</dd></div>
              <div className="flex items-center justify-between gap-4"><dt className="text-[12px] text-muted">Scheduled time</dt><dd className="text-right text-[13px] font-bold">{nepalTime(preview.shift_start)} – {nepalTime(preview.shift_end)} · Nepal time</dd></div>
              <div className="flex items-center justify-between gap-4"><dt className="text-[12px] text-muted">Authorized teacher</dt><dd className="text-right text-[13px] font-bold">{preview.teacher_name}</dd></div>
            </dl>
            {preview.board_transfer && <div role="status" className="mt-6 rounded-xl border border-[#F5D8A8] bg-[#FFF7E8] p-3.5 text-[12px] leading-5 text-[#7F510F]">
              This will disconnect the previous board session from this shift. Approve only if you have checked the physical room and no lesson is in progress. Interrupted work must be recovered first.
            </div>}
            <div className="mt-6 flex items-start gap-2 rounded-xl bg-[#F3F7FD] p-3.5 text-[11px] leading-5 text-[#5A6F8A]"><LockKeyhole size={17} className="mt-0.5 shrink-0 text-[#6484AD]"/> Approving opens this class shift only. It does not unlock your personal files or begin a lesson.</div>
            {!approved && <p role="status" className="mt-4 text-[12px] text-muted">{expired ? 'Opening code expired. Request a fresh QR on the board.' : 'Code expires in ' + Math.max(0, Math.ceil((Date.parse(preview.expires_at)-clock)/1000)) + ' seconds'}</p>}
            {!approved && <button type="button" disabled={approving || expired || attempted || identityChanged} onClick={approve} className="focus-ring mt-6 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[13px] bg-[#155EEF] px-5 text-[13px] font-bold text-white hover:bg-[#0E4DCF] disabled:opacity-50">{approving ? <Loader2 className="animate-spin" size={17}/> : <Check size={19}/>} {approving ? 'Approving…' : (preview.board_transfer ? 'Approve board transfer' : 'Approve and open shift')} <ArrowRight size={17}/></button>}
          </div>}
          <Link to="/app" className="focus-ring mt-5 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl text-[12px] font-semibold text-[#60768F] hover:bg-[#F7F9FD]"><ArrowLeft size={15}/>{approved ? 'Return to workspace' : 'Not my class — go back'}</Link>
          <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[10px] text-[#9AA8B8]"><Clock3 size={13}/> Each opening QR can be approved only once and expires shortly.</p>
        </div>
      </main>
      <p className="mx-auto mt-5 max-w-[370px] text-center text-[11px] leading-5 text-[#8494A8]">Never approve a shift you do not recognize. The class name and scheduled time must match the physical board.</p>
    </div>
  </div>
}
