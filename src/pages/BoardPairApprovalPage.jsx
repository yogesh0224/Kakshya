import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import { listInstitutions } from '../lib/institutionApi'
import { approveBoardConnection, loadRoomDevices } from '../lib/classroomAccessApi'
import { validBoardPairRequestId } from '../lib/boardPairApproval'

const field = 'focus-ring min-h-12 w-full rounded-xl border border-line bg-white px-4 text-[14px] text-ink'
const button = 'focus-ring min-h-12 w-full rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-50'

export default function BoardPairApprovalPage() {
  const [params] = useSearchParams()
  const requestId = params.get('request') || ''
  const session = getAuthSession()
  return <main className="mx-auto min-h-screen max-w-[480px] space-y-6 px-5 py-8">
    <Link to="/institutions" aria-label="Back to institutions"><BrandMark/></Link>
    <section className="space-y-4 rounded-xl border border-line bg-white p-5">
      <h1 className="text-[22px] font-bold text-ink">Approve room board</h1>
      {!validBoardPairRequestId(requestId) ? <p role="alert" className="text-[13px] text-danger-strong">Invalid board request. Scan a fresh QR from the board.</p>
        : session?.authSource !== 'django' ? <p role="alert" className="text-[13px] text-danger-strong">Use your institution owner or coordinator account.</p>
        : <PairForm key={requestId + '/' + session.userId} requestId={requestId}/>}
      <Link className="text-[13px] font-semibold text-brand underline" to="/institutions">Back to institutions</Link>
    </section>
  </main>
}

function PairForm({ requestId }) {
  const [organizations, setOrganizations] = useState([])
  const [orgId, setOrgId] = useState('')
  const [rooms, setRooms] = useState([])
  const [roomId, setRoomId] = useState('')
  const [code, setCode] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [roomsLoading, setRoomsLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [approved, setApproved] = useState(false)
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    listInstitutions().then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) { setError(result.error || 'Could not load institutions.'); return }
      const allowed = (result.data?.institutions || []).filter((org) => ['owner', 'coordinator'].includes(org.role))
      setOrganizations(allowed)
      if (!allowed.length) setError('This account does not manage any institutions.')
    })
    return () => { active = false }
  }, [retry])
  useEffect(() => {
    if (!orgId) return undefined
    let active = true
    setRoomsLoading(true)
    loadRoomDevices(orgId).then((result) => {
      if (!active) return
      setRoomsLoading(false)
      if (!result.ok) { setError(result.error || 'Could not load rooms.'); return }
      setRooms((result.data?.rooms || []).filter((room) => room.enabled && !room.paired && room.classes?.length))
    })
    return () => { active = false }
  }, [orgId, retry])
  const selected = rooms.find((room) => room.id === roomId)
  async function approve(event) {
    event.preventDefault()
    if (lock.current || approved || roomsLoading || !selected || !confirmed || !/^[0-9]{6}$/.test(code)) return
    lock.current = true
    setBusy(true); setError('')
    try {
      const result = await approveBoardConnection(orgId, roomId, code, requestId)
      if (result.ok) setApproved(true)
      else setError(result.error || 'Approval failed. Check the code or scan a fresh QR.')
    } catch { setError('Approval unavailable. Check your connection and retry.') }
    finally { lock.current = false; setBusy(false) }
  }
  if (approved) return <div role="status" className="space-y-2 rounded-xl bg-subtle p-4">
    <p className="font-semibold text-ink">Room approved: {selected?.name}</p>
    <p className="text-[13px] text-muted">Return to the physical board. Check its institution and room name, then select Confirm and connect. Approval alone does not pair the board.</p>
  </div>
  return <form onSubmit={approve} className="space-y-4">
    <p className="text-[13px] text-muted">Choose the actual room, match the six digits on its screen, and confirm on the board afterward. The request expires after five minutes.</p>
    {loading && <p role="status" className="text-[13px] text-muted">Loading institutions…</p>}
    {error && <div role="alert" className="rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{error}
      <button type="button" className="ml-2 underline" disabled={busy} onClick={() => {
        setRooms([]); setRoomId(''); setConfirmed(false); setRetry((n) => n + 1)
      }}>Refresh directory</button></div>}
    <label className="block space-y-1"><span className="text-[13px] font-semibold">Institution</span>
      <select className={field} value={orgId} required disabled={busy || loading}
        onChange={(event) => {
          setRooms([]); setRoomId(''); setConfirmed(false); setError(''); setOrgId(event.target.value)
        }}>
        <option value="">Select institution</option>
        {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
      </select>
    </label>
    <label className="block space-y-1"><span className="text-[13px] font-semibold">Physical room</span>
      <select className={field} value={roomId} required disabled={busy || roomsLoading || !orgId}
        onChange={(event) => { setRoomId(event.target.value); setConfirmed(false) }}>
        <option value="">{roomsLoading ? 'Loading rooms…' : 'Select room'}</option>
        {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select>
    </label>
    {orgId && !roomsLoading && !rooms.length && <p className="text-[13px] text-muted">No unpaired assigned rooms available. Manage the room in Institutions first; disconnect an existing board explicitly.</p>}
    <label className="block space-y-1"><span className="text-[13px] font-semibold">Six-digit board code</span>
      <input className={field + ' text-center font-mono text-xl tracking-widest'} inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6} value={code}
        disabled={busy} onChange={(event) => { setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6)); setConfirmed(false) }}/>
    </label>
    <label className="flex items-start gap-2 text-[13px] text-ink"><input type="checkbox" className="mt-1" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)}/>
      I have checked that this is the physical room and the displayed code matches.</label>
    <button type="submit" className={button} disabled={busy || loading || roomsLoading || !selected || !confirmed || !/^[0-9]{6}$/.test(code)}>{busy ? 'Approving…' : 'Approve connection'}</button>
  </form>
}
