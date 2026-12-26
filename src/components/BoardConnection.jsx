import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { boardPairApprovalUrl, verifiedBoardConnectionReceipt, verifiedBoardEnrollmentRequest, verifiedBoardEnrollmentStatus } from '../lib/boardPairApproval'
import { readBoardEnrollmentMarker, writeBoardEnrollmentMarker, clearBoardEnrollmentMarker } from '../lib/boardEnrollmentRecovery'
import { classroomApprovalQrPolicy } from '../lib/classroomApprovalQr'
import { startBoardConnection, checkBoardConnection, claimBoardConnection, cancelBoardConnection } from '../lib/classroomAccessApi'

const primary = 'focus-ring min-h-12 w-full rounded-xl bg-brand px-4 py-3 font-semibold text-white disabled:opacity-50'
const secondary = 'focus-ring min-h-11 rounded-xl border border-line px-4 py-2 text-[13px] font-semibold text-ink disabled:opacity-50'

export default function BoardConnection({ compact = false, onPaired, onBusy, onRecoveryChange, disabled }) {
  const [request, setRequest] = useState(null)
  const [approval, setApproval] = useState(null)
  const [verifiedAt, setVerifiedAt] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [cancelPending, setCancelPending] = useState(false)
  const claimAttempted = useRef(false)
  const [clock, setClock] = useState(Date.now())
  const lock = useRef(false)
  const generation = useRef(0)
  useEffect(() => () => { generation.current += 1 }, [])
  useEffect(() => () => onRecoveryChange(false), [onRecoveryChange])
  const seconds = request ? Math.max(0, Math.ceil((Date.parse(request.expires_at) - clock) / 1000)) : 0
  const qrPolicy = classroomApprovalQrPolicy(window.location.origin, import.meta.env?.VITE_PUBLIC_SITE_URL)
  const qrUrl = boardPairApprovalUrl(request?.request_id, qrPolicy.origin)
  async function start() {
    if (lock.current || disabled || uncertain || (request && Date.now() < Date.parse(request.expires_at))) return
    const previous = readBoardEnrollmentMarker()
    if (previous && (previous.phase === 'claim' || previous.expiresAt > Date.now() || !clearBoardEnrollmentMarker(previous.requestId))) {
      setError('An earlier connection is unresolved. Reload this board to review that request.'); return
    }
    lock.current = true
    const current = ++generation.current
    claimAttempted.current = false
    setUncertain(false); setCancelPending(false); onRecoveryChange(false)
    setBusy(true); onBusy(true); setError(''); setRequest(null); setApproval(null); setVerifiedAt(0)
    try {
      const result = await startBoardConnection()
      if (generation.current !== current) return
      if (!result.ok || !verifiedBoardEnrollmentRequest(result.data)) {
        setError(result.uncertain ? 'No board code was confirmed. An unseen request may expire on the server; do not ask an administrator to approve it. Generate a new code when ready.' : result.error || 'Could not generate a board code. Try again.'); return
      }
      if (!writeBoardEnrollmentMarker(result.data)) {
        setError('Cannot retain the non-secret recovery marker. Allow site storage before generating a new connection. Do not approve the unseen code.'); return
      }
      setClock(Date.now()); setRequest(result.data); onRecoveryChange(true)
    } finally { lock.current = false; setBusy(false); onBusy(false) }
  }
  useEffect(() => {
    if (!request) return undefined
    const controller = new AbortController()
    const current = generation.current
    let stopped = false
    let inFlight = false
    const poll = async () => {
      if (stopped || inFlight || lock.current || cancelPending || claimAttempted.current || Date.now() >= Date.parse(request.expires_at)) return
      inFlight = true
      try {
        const result = await checkBoardConnection(request.device_token, controller.signal)
        if (stopped || generation.current !== current || lock.current || claimAttempted.current) return
        if (result.ok && verifiedBoardEnrollmentStatus(result.data, request)) {
          setVerifiedAt(Date.now()); setError('')
          setApproval(result.data.status === 'approved' ? result.data : null)
        } else if (result.status === 403 || result.status === 401) {
          if (readBoardEnrollmentMarker()?.phase === 'waiting') clearBoardEnrollmentMarker(request.request_id)
          setRequest(null); setApproval(null); setVerifiedAt(0); onRecoveryChange(false)
          setError('Connection expired or unavailable. Generate a new code.')
        } else {
          setVerifiedAt(0)
          setError(result.error || 'Connection status could not be verified. Retrying…')
        }
      } finally { inFlight = false }
    }
    const timer = setInterval(() => { setClock(Date.now()); void poll() }, 3000)
    const ticker = setInterval(() => setClock(Date.now()), 1000)
    void poll()
    return () => { stopped = true; controller.abort(); clearInterval(timer); clearInterval(ticker) }
  }, [request, cancelPending])
  async function confirm() {
    if (lock.current || disabled || cancelPending || !request || !approval || (!uncertain && (seconds <= 0 || Date.now() - verifiedAt > 10000))) return
    if (!writeBoardEnrollmentMarker(request, approval.room_id)) {
      setError('Cannot retain the expected room for recovery. Check site storage and retry this request.'); return
    }
    lock.current = true; setBusy(true); onBusy(true); setError('')
    // Keep the original proof in memory. The server may have committed
    // even if the claim response or cookie delivery failed.
    claimAttempted.current = true
    setUncertain(true); onRecoveryChange(true)
    try {
      if (uncertain && seconds > 0) {
        const existing = await onPaired(approval.room_id)
        if (existing?.ok) return
      }
      if (Date.now() < Date.parse(request.expires_at)) {
        const result = await claimBoardConnection(request.device_token, approval.room_id)
        if (!result.ok || !verifiedBoardConnectionReceipt(result.data, approval.room_id)) {
          const checked = await onPaired(approval.room_id)
          if (!checked?.ok) setError(result.error || 'Connection not confirmed. Retry this same room before the code expires.')
          return
        }
      }
      const checked = await onPaired(approval.room_id)
      if (!checked?.ok) setError(seconds > 0
        ? 'Room connection not verified. Retry the same connection.'
        : 'Connection request expired. Ask the coordinator to check whether this room is paired before disconnecting it.')
    } catch {
      setError('Connection not confirmed. Retry the same room; do not replace its pairing.')
    } finally { lock.current = false; setBusy(false); onBusy(false) }
  }
  async function reset() {
    if (lock.current || uncertain || !request) return
    lock.current = true
    const token = request.device_token
    setCancelPending(true); onRecoveryChange(true)
    setBusy(true); onBusy(true); setError('')
    try {
      const result = await cancelBoardConnection(token)
      if (result.ok && result.data?.status === 'cancelled') {
        if (readBoardEnrollmentMarker()?.phase === 'waiting') clearBoardEnrollmentMarker(request.request_id)
        generation.current += 1; setRequest(null); setApproval(null); setVerifiedAt(0)
        setCancelPending(false); onRecoveryChange(false)
      } else {
        setError('Cancellation was not confirmed. Retry cancellation for this same request or let the original code expire. Do not approve or replace it.')
      }
    } finally { lock.current = false; setBusy(false); onBusy(false) }
  }
  return <section aria-label="Connect using a short code" className="mt-6 space-y-4">
    {!request || (seconds <= 0 && !uncertain) ? <>
      {!compact && <p className="text-[14px] text-muted">Generate a connection code, then ask your school administrator to scan the QR or enter the six digits manually.</p>}
      <button type="button" className={primary} disabled={busy || disabled} onClick={start}>{busy ? 'Generating…' : request ? 'Generate new code' : 'Get connection code'}</button>
      {request && <p role="status" className="text-[13px] text-muted">The previous code expired.</p>}
    </> : cancelPending ? <div className="rounded-xl border border-line p-4 text-center">
      <p role="status" className="text-[13px] text-muted">Cancellation not yet confirmed. Do not approve this code. It expires in {seconds} seconds.</p>
      <button type="button" className={primary + ' mt-3'} disabled={busy || disabled} onClick={reset}>{busy ? 'Cancelling…' : 'Retry cancellation'}</button>
    </div> : approval ? <div className="rounded-xl border border-line p-4 text-center">
      <p className="text-[13px] text-muted">Confirm this physical room</p>
      <h2 className="mt-2 break-words text-2xl font-bold text-ink">{approval.room_name}</h2>
      <p className="mt-1 break-words text-muted">{approval.institution_name}</p>
      <p className="my-4 text-[13px] text-muted">{uncertain
        ? 'Connection is not yet verified. Retry the same room; do not generate a replacement code. After expiry, ask the coordinator to review the pairing.'
        : clock - verifiedAt > 10000 ? 'Room approval is being rechecked. Do not confirm until verified.' : 'Only confirm if this is the room you are in.'}</p>
      <button type="button" className={primary} disabled={busy || disabled || (!uncertain && clock - verifiedAt > 10000)} onClick={confirm}>{busy ? 'Connecting…' : uncertain ? (seconds > 0 ? 'Retry same connection' : 'Check room connection') : 'Confirm and connect'}</button>
      {!uncertain && <button type="button" className={secondary + ' mt-2 w-full'} disabled={busy} onClick={reset}>Wrong room? Start again</button>}
      {uncertain && <p role="status" className="mt-2 text-[12px] text-muted">{seconds > 0 ? 'Retry available for ' + seconds + ' seconds.' : 'Original request expired. Ask the coordinator to review the room, then reload for connection recovery.'}</p>}
    </div> : <div className="rounded-xl border border-line bg-subtle p-5 text-center">
      {qrUrl && <div className="mb-4">
        <div className="mx-auto w-fit rounded-xl bg-white p-3"><QRCodeSVG value={qrUrl} size={184} level="M" title="Scan to approve this board"/></div>
        {!compact && <p className="mt-2 text-[13px] font-medium text-ink">Scan at the same site, then enter these six digits.</p>}
      </div>}
      {(qrPolicy.notice || !qrUrl) && <p role="status" className="mb-3 text-[12px] text-muted">
        {qrPolicy.notice || 'QR unavailable. Ask the administrator to enter the six-digit code manually.'}
      </p>}
      <p className="text-[13px] font-semibold text-muted">Board connection code</p>
      <p className="my-3 font-mono text-4xl font-bold tracking-widest text-ink">{request.code.slice(0,3)} {request.code.slice(3)}</p>
      <p className="text-[13px] text-muted">Expires in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>
      <p role="status" className="mt-3 font-semibold text-ink">Waiting for administrator approval</p>
      {!compact && <p className="mt-2 text-[13px] text-muted">Institutions → Classrooms → Rooms &amp; boards → Connect board</p>}
      <button type="button" className={secondary + ' mt-4'} disabled={busy} onClick={reset}>Cancel request</button>
    </div>}
    {error && <p role="alert" className="rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{error}</p>}
  </section>
}
