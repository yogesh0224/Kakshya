import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, MonitorUp, ShieldCheck, XCircle } from 'lucide-react'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import { listInstitutions } from '../lib/institutionApi'
import { approveBoardQrPairing, loadRoomDevices } from '../lib/classroomAccessApi'

const field = 'focus-ring min-h-12 w-full rounded-xl border border-[#D8E3F2] bg-white px-4 text-[14px] font-medium text-ink'
const roles = new Set(['owner', 'coordinator', 'manager'])

export default function RoomBoardPairApprovalPage() {
  // Keep a scanned high-entropy QR token in memory only; never save it in a
  // browser account cache, student storage, or analytics event.
  const [challenge] = useState(() => new URLSearchParams(window.location.search).get('challenge') || '')
  const [organizations, setOrganizations] = useState([])
  const [organizationId, setOrganizationId] = useState('')
  const [rooms, setRooms] = useState([])
  const [roomId, setRoomId] = useState('')
  const [digits, setDigits] = useState('')
  const [loading, setLoading] = useState(true)
  const [roomsLoading, setRoomsLoading] = useState(false)
  const [approving, setApproving] = useState(false)
  const [approved, setApproved] = useState(false)
  const [error, setError] = useState('')
  const [roomError, setRoomError] = useState('')
  const session = getAuthSession()

  useEffect(() => {
    if (challenge) window.history.replaceState(window.history.state, '', '/classroom/pair')
    if (!challenge) {
      setError('No pairing QR was provided. Open a new QR on the classroom board.')
      setLoading(false)
      return undefined
    }
    if (session?.authSource !== 'django') {
      setError('Sign in with an institution coordinator account to approve a room board.')
      setLoading(false)
      return undefined
    }
    let active = true
    listInstitutions().then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) { setError(result.error); return }
      const allowed = (result.data?.institutions || []).filter(
        (org) => roles.has(org.role),
      )
      setOrganizations(allowed)
      setOrganizationId(allowed[0]?.id || '')
      if (!allowed.length) setError('This account does not coordinate any institutions.')
    })
    return () => { active = false }
  }, [challenge, session?.userId, session?.authSource])

  useEffect(() => {
    if (!organizationId) { setRooms([]); setRoomId(''); return undefined }
    let active = true
    setRoomsLoading(true)
    setRoomError('')
    setRooms([])
    setRoomId('')
    loadRoomDevices(organizationId).then((result) => {
      if (!active) return
      setRoomsLoading(false)
      if (!result.ok) { setRoomError(result.error); return }
      const options = (result.data?.rooms || []).filter(
        (room) => room.enabled && room.classes?.length,
      )
      setRooms(options)
      // Never silently bind a board to the first room in a school's list.
      // The coordinator must explicitly identify its physical room.
      setRoomId('')
    })
    return () => { active = false }
  }, [organizationId])

  const chosen = rooms.find((room) => room.id === roomId)
  async function approve(event) {
    event.preventDefault()
    if (approving || approved || !challenge || !chosen || !/^\d{6}$/.test(digits)) return
    setApproving(true)
    setError('')
    const result = await approveBoardQrPairing(
      organizationId, roomId, challenge, digits,
    )
    setApproving(false)
    if (!result.ok) {
      setError(result.error || 'Pairing could not be approved. Check the board and retry.')
      return
    }
    setApproved(true)
  }

  return <div className="min-h-screen bg-[#F6F8FC] px-4 pb-12 pt-5 text-[#14243D]">
    <main className="mx-auto max-w-[520px]">
      <div className="flex items-center justify-between gap-2">
        <Link className="focus-ring rounded-lg" to="/institutions" aria-label="Back to institutions">
          <BrandMark/>
        </Link>
        <span className="rounded-full border border-[#DBE4F0] bg-white px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-[#60748C]">Coordinator · Device setup</span>
      </div>
      <div className="mt-10 overflow-hidden rounded-[26px] border border-[#DBE5F2] bg-white shadow-[0_15px_55px_rgba(30,64,120,.07)]">
        <header className="bg-gradient-to-br from-[#173B71] to-[#1B60BC] px-7 py-8 text-white">
          <ShieldCheck size={28}/>
          <h1 className="mt-4 text-[27px] font-extrabold tracking-tight">{approved ? 'Board pairing approved' : 'Approve this classroom board'}</h1>
          <p className="mt-2 text-[13px] leading-6 text-[#DDEBFF]">Choose the exact room and verify the six-digit number displayed on the physical smartboard. This does not grant teacher access or reveal personal Library files.</p>
        </header>
        <div className="px-7 py-7">
          {loading && <p role="status" className="flex items-center gap-2 text-[13px] text-muted"><Loader2 className="animate-spin" size={17}/> Loading your institutions…</p>}
          {error && <p role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-[#F3D2D1] bg-[#FFF4F4] p-3 text-[12px] text-[#94403E]"><XCircle size={17}/>{error}</p>}
          {approved ? <div role="status" className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-[#CDEBD9] bg-[#F1FCF6] p-4 text-[#1D7250]">
              <CheckCircle2 className="shrink-0" size={23}/>
              <div><p className="font-bold">Approved: {chosen?.name}</p><p className="mt-1 text-[12px]">The smartboard should pair automatically. Check that it reports online in Rooms & boards.</p></div>
            </div>
            <Link to="/institutions?tab=classroom" className="focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#155EEF] px-4 text-[13px] font-bold text-white">Back to institution</Link>
          </div> : !loading && organizations.length > 0 && <form onSubmit={approve} className="space-y-5">
            <label className="block">
              <span className="mb-2 block text-[12px] font-bold text-ink">Institution</span>
              <select className={field} value={organizationId}
                onChange={(event) => setOrganizationId(event.target.value)}>
                {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-2 block text-[12px] font-bold text-ink">Room to pair</span>
              <select className={field} value={roomId} required
                onChange={(event) => setRoomId(event.target.value)} disabled={roomsLoading || !rooms.length}>
                <option value="">{roomsLoading ? 'Loading rooms…' : !rooms.length ? 'No rooms ready' : 'Choose the physical room'}</option>
                {rooms.map((room) => <option key={room.id} value={room.id}>
                  {/^room\b/i.test(room.name) ? room.name : 'Room ' + room.name}
                </option>)}
              </select>
              {roomError && <span role="alert" className="mt-2 block text-[12px] text-danger-strong">{roomError}</span>}
              {!roomsLoading && !rooms.length && <span className="mt-2 block text-[12px] text-muted">Create and assign a room under Institutions → Classrooms → Rooms & boards first.</span>}
            </label>
            {chosen?.paired && <p role="status" className="rounded-xl border border-[#F5D9A5] bg-[#FFF8E9] p-3 text-[12px] leading-5 text-[#765215]">
              This room already has a paired board. Approving a replacement will disconnect the previous board. Do not replace it during active teaching or before unsaved work is recovered.
            </p>}
            <label className="block">
              <span className="mb-2 block text-[12px] font-bold text-ink">Six digits shown on the smartboard</span>
              <input className={field + ' text-center font-mono text-[24px] tracking-[0.24em]'} type="text"
                inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                pattern="[0-9]{6}" placeholder="000000" required
                value={digits} onChange={(event) => setDigits(event.target.value.replace(/\D/g, '').slice(0, 6))}/>
              <span className="mt-2 block text-[11px] leading-5 text-muted">Look at the physical board before entering the number. This prevents approving a QR for another device.</span>
            </label>
            <button type="submit" disabled={approving || !chosen || !/^\d{6}$/.test(digits) || !challenge}
              className="focus-ring flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#155EEF] px-4 text-[13px] font-bold text-white disabled:opacity-50">
              {approving ? <Loader2 className="animate-spin" size={17}/> : <MonitorUp size={18}/>}
              {approving ? 'Approving…' : 'Approve pairing for this room'}
            </button>
          </form>}
          <Link to="/institutions" className="focus-ring mt-5 flex min-h-10 items-center justify-center gap-2 text-[12px] font-semibold text-muted"><ArrowLeft size={15}/> Return to institutions</Link>
        </div>
      </div>
      <p className="mx-auto mt-4 max-w-[400px] text-center text-[11px] leading-5 text-muted">Pairing expires after 10 minutes. Scan only QR codes displayed by your own classroom boards.</p>
    </main>
  </div>
}
