import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthRevision, getAuthSession, subscribeToAuthChanges } from '../lib/localAuth'
import { listInstitutions } from '../lib/institutionApi'
import { approveBoardConnection, loadRoomDevices } from '../lib/classroomAccessApi'
import { validBoardPairRequestId, verifiedBoardApprovalReceipt } from '../lib/boardPairApproval'
import { classroomCredentialError } from '../lib/classroomPairingCode'

const field = 'focus-ring min-h-12 w-full rounded-xl border border-line bg-white px-4 text-[14px] text-ink'
const button = 'focus-ring min-h-12 w-full rounded-xl bg-brand px-4 font-semibold text-white disabled:opacity-50'

export default function BoardPairApprovalPage() {
  const [params] = useSearchParams()
  const requestId = params.get('request') || ''
  const authRevision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const session = getAuthSession()
  return <main className="mx-auto min-h-screen max-w-[520px] space-y-5 px-4 py-5 sm:px-6">
    <Link to="/institutions" aria-label="Back to institutions" className="focus-ring inline-block rounded-lg"><BrandMark/></Link>
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-app sm:p-7">
      <h1 className="ui-page-title text-ink">Approve room board</h1>
      {!validBoardPairRequestId(requestId) ? <p role="alert" className="text-[13px] text-danger-strong">Invalid board request. Scan a fresh QR from the board.</p>
        : session?.authSource !== 'django' ? <p role="alert" className="text-[13px] text-danger-strong">Use your institution owner or coordinator account.</p>
        : <PairForm key={requestId + '/' + session.userId + '/' + authRevision} requestId={requestId} userId={session.userId} authRevision={authRevision}/>}
      <Link className="focus-ring inline-flex min-h-10 items-center rounded-lg text-sm font-semibold text-brand hover:underline" to="/institutions">Back to institutions</Link>
    </section>
  </main>
}

function PairForm({ requestId, userId, authRevision }) {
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
  const [approved, setApproved] = useState(null)
  const [uncertain, setUncertain] = useState(false)
  const [directoryReady, setDirectoryReady] = useState(false)
  const [loadedOrg, setLoadedOrg] = useState('')
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  const mounted = useRef(false)
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const isCurrent = () => mounted.current && getAuthRevision() === authRevision && getAuthSession()?.userId === userId && getAuthSession()?.authSource === 'django'
  useEffect(() => {
    let active = true
    setLoading(true); setError(''); setDirectoryReady(false)
    setOrganizations([]); setOrgId(''); setRooms([]); setLoadedOrg(''); setRoomId(''); setConfirmed(false); setCode('')
    listInstitutions(authRevision).then((result) => {
      if (!active || !isCurrent()) return
      setLoading(false)
      if (!result.ok || !Array.isArray(result.data?.institutions)) { setError(result.error || 'Could not verify institutions.'); return }
      const allowed = result.data.institutions.filter((org) => org && typeof org.id === 'string' && org.id && typeof org.name === 'string' && ['owner', 'coordinator'].includes(org.role))
      setOrganizations(allowed); setDirectoryReady(true)
      if (!allowed.length) setError('This account does not manage any institutions.')
    })
    return () => { active = false }
  }, [retry, authRevision])
  useEffect(() => {
    if (!directoryReady || !orgId || !organizations.some(org => org.id === orgId)) { setRoomsLoading(false); return undefined }
    let active = true
    setRoomsLoading(true); setLoadedOrg(''); setRooms([]); setRoomId(''); setConfirmed(false)
    loadRoomDevices(orgId, authRevision).then((result) => {
      if (!active || !isCurrent()) return
      setRoomsLoading(false)
      if (!result.ok || !Array.isArray(result.data?.rooms)) { setError(result.error || 'Could not verify rooms.'); return }
      setRooms(result.data.rooms.filter((room) => room && typeof room.id === 'string' && room.id && typeof room.name === 'string' && room.enabled && !room.paired && room.enabled === true && room.paired === false && Array.isArray(room.classes) && room.classes.length))
      setLoadedOrg(orgId)
    })
    return () => { active = false }
  }, [orgId, directoryReady, authRevision, organizations])
  const selected = directoryReady && loadedOrg === orgId && organizations.some(org => org.id === orgId) && rooms.find((room) => room.id === roomId)
  async function approve(event) {
    event.preventDefault()
    if (!isCurrent() || lock.current || approved || uncertain || loading || roomsLoading || !selected || !confirmed || !/^[0-9]{6}$/.test(code)) return
    lock.current = true
    setBusy(true); setError('')
    try {
      const result = await approveBoardConnection(orgId, roomId, code, requestId, authRevision)
      if (!isCurrent()) return
      if (result.ok && verifiedBoardApprovalReceipt(result.data, { requestId, orgId, roomId, userId })) {
        setApproved(result.data); setCode(''); setConfirmed(false)
      } else if (result.ok || result.uncertain) {
        setUncertain(true); setCode(''); setConfirmed(false)
        setError('Approval was not confirmed. Check the original physical board. Do not approve another room or generate a replacement until this request is resolved.')
      } else {
        setConfirmed(false)
        setError(result.error || 'Approval failed. Check the code or scan a fresh QR.')
      }
    } catch {
      if (isCurrent()) {
        setUncertain(true); setCode(''); setConfirmed(false)
        setError('Approval was not confirmed. Check the original physical board before trying again.')
      }
    } finally { lock.current = false; if (isCurrent()) setBusy(false) }
  }
  if (approved) return <div role="status" className="space-y-2 rounded-xl bg-subtle p-4">
    <p className="font-semibold text-ink">Room approved: {approved.room_name}</p>
    <p className="text-[13px] text-muted">Return to the physical board. Check its institution and room name, then select Confirm and connect. Approval alone does not pair the board.</p>
  </div>
  if (uncertain) return <div role="alert" className="space-y-2 rounded-xl bg-subtle p-4">
    <p className="font-semibold text-ink">Approval not confirmed</p>
    <p className="text-[13px] text-muted">{error}</p>
  </div>
  return <form onSubmit={approve} className="space-y-4">
    <p className="text-[13px] text-muted">Choose the actual room, match the six digits on its screen, and confirm on the board afterward. The request expires after five minutes.</p>
    {loading && <p role="status" className="text-[13px] text-muted">Loading institutions…</p>}
    {error && <div role="alert" className="rounded-lg bg-danger-soft p-3 text-[13px] text-danger-strong">{error}
      <button type="button" className="ml-2 underline" disabled={busy} onClick={() => {
        setDirectoryReady(false); setLoadedOrg(''); setRooms([]); setRoomId(''); setConfirmed(false); setRetry((n) => n + 1)
      }}>Refresh directory</button></div>}
    <label className="block space-y-1"><span className="text-[13px] font-semibold">Institution</span>
      <select className={field} value={orgId} required disabled={busy || loading}
        onChange={(event) => {
          setRooms([]); setLoadedOrg(''); setRoomId(''); setConfirmed(false); setCode(''); setError(''); setOrgId(event.target.value)
        }}>
        <option value="">Select institution</option>
        {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
      </select>
    </label>
    <label className="block space-y-1"><span className="text-[13px] font-semibold">Physical room</span>
      <select className={field} value={roomId} required disabled={busy || loading || roomsLoading || !directoryReady || loadedOrg !== orgId}
        onChange={(event) => { setRoomId(event.target.value); setConfirmed(false) }}>
        <option value="">{roomsLoading ? 'Loading rooms…' : 'Select room'}</option>
        {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select>
    </label>
    {orgId && !roomsLoading && !rooms.length && <p className="text-[13px] text-muted">No unpaired assigned rooms available. Manage the room in Institutions first; disconnect an existing board explicitly.</p>}
    <label className="block space-y-1"><span className="text-[13px] font-semibold">Six-digit board code</span>
      <input className={field + ' text-center font-mono text-xl tracking-widest'} inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" value={code}
        disabled={busy} onChange={(event) => { setCode(event.target.value); setConfirmed(false) }}/>
    </label>
    {classroomCredentialError(code, 'connection') && <p role="status" className="text-[12px] text-danger-strong">{classroomCredentialError(code, 'connection')}</p>}
    <label className="flex items-start gap-2 text-[13px] text-ink"><input type="checkbox" className="mt-1" checked={confirmed} disabled={busy} onChange={(event) => setConfirmed(event.target.checked)}/>
      I have checked that this is the physical room and the displayed code matches.</label>
    <button type="submit" className={button} disabled={busy || loading || roomsLoading || !selected || !confirmed || !/^[0-9]{6}$/.test(code)}>{busy ? 'Approving…' : 'Approve connection'}</button>
  </form>
}
