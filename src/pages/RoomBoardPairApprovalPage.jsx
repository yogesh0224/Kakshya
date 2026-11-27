import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Loader2, MonitorUp } from 'lucide-react'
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

  return <div className="min-h-screen bg-[#F7F9FC] px-4 py-6 text-[#14243D] sm:py-9">
    <main className="mx-auto max-w-[480px]">
      <div className="flex items-center justify-between gap-3">
        <Link className="focus-ring rounded-lg" to="/institutions" aria-label="Back to institutions">
          <BrandMark/>
        </Link>
        <Link to="/institutions" className="focus-ring inline-flex min-h-10 items-center gap-2 text-[12px] font-medium text-muted hover:text-ink">
          <ArrowLeft size={15}/> Back
        </Link>
      </div>

      <section className="mt-8 rounded-[22px] border border-[#DFE6EF] bg-white px-6 py-7 shadow-[0_12px_32px_rgba(28,53,89,.035)] sm:px-8 sm:py-8">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#EEF4FF] text-[#185CE4]">
            {approved ? <CheckCircle2 size={21}/> : <MonitorUp size={21}/>}
          </span>
          <div className="min-w-0">
            <h1 className="text-[22px] font-bold tracking-tight text-ink">
              {approved ? 'Board approved' : 'Approve board'}
            </h1>
            <p className="mt-1 text-[13px] text-muted">
              {approved ? 'Pairing is completing on the board.' : 'Select a room and match the six digits.'}
            </p>
          </div>
        </div>

        {loading && <p role="status" className="mt-8 flex items-center gap-2 text-[13px] text-muted">
          <Loader2 className="animate-spin" size={17}/> Loading rooms…
        </p>}
        {error && <p role="alert" className="mt-6 rounded-xl border border-[#F1D6D6] bg-[#FFF7F7] p-3 text-[12px] text-[#9B4242]">{error}</p>}

        {approved ? <div role="status" className="mt-7 space-y-5">
          <div className="rounded-xl border border-[#D2EBDC] bg-[#F5FBF7] px-4 py-3.5">
            <p className="text-[14px] font-semibold text-[#22714C]">{chosen?.name} · Approved</p>
            <p className="mt-1 text-[12px] text-[#527563]">Your board will connect automatically.</p>
          </div>
          <Link to="/institutions?tab=classroom"
            className="focus-ring inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#155EEF] px-4 text-[13px] font-semibold text-white">
            Done
          </Link>
        </div> : !loading && organizations.length > 0 && <form onSubmit={approve} className="mt-7 space-y-5">
          <label className="block">
            <span className="mb-2 block text-[12px] font-semibold text-[#405168]">Institution</span>
            <select className={field} value={organizationId}
              onChange={(event) => setOrganizationId(event.target.value)}>
              {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-2 block text-[12px] font-semibold text-[#405168]">Room</span>
            <select className={field} value={roomId} required
              onChange={(event) => setRoomId(event.target.value)} disabled={roomsLoading || !rooms.length}>
              <option value="">{roomsLoading ? 'Loading rooms…' : !rooms.length ? 'No rooms available' : 'Select room'}</option>
              {rooms.map((room) => <option key={room.id} value={room.id}>
                {/^room\b/i.test(room.name) ? room.name : 'Room ' + room.name}
              </option>)}
            </select>
            {roomError && <span role="alert" className="mt-2 block text-[12px] text-danger-strong">{roomError}</span>}
            {!roomsLoading && !rooms.length && <span className="mt-2 block text-[12px] text-muted">Add and assign a room in Institutions first.</span>}
          </label>
          {chosen?.paired && <p role="status"
            className="rounded-lg bg-[#FFF8EB] px-3 py-2.5 text-[12px] text-[#86632A]">
            This will replace the currently paired board.
          </p>}
          <label className="block">
            <span className="mb-2 block text-[12px] font-semibold text-[#405168]">Verification code</span>
            <input className={field + ' text-center font-mono text-[25px] tracking-[.2em]'} type="text"
              inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              pattern="[0-9]{6}" placeholder="000000" required
              value={digits} onChange={(event) => setDigits(event.target.value.replace(/\D/g, '').slice(0, 6))}/>
          </label>
          <button type="submit" disabled={approving || !chosen || !/^\d{6}$/.test(digits) || !challenge}
            className="focus-ring flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#155EEF] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#0E4DCF] disabled:opacity-50">
            {approving && <Loader2 className="animate-spin" size={17}/>}
            {approving ? 'Approving…' : 'Approve pairing'}
          </button>
        </form>}
      </section>
      <p className="mt-4 text-center text-[11px] text-[#8290A3]">Pairing expires after 10 minutes.</p>
    </main>
  </div>
}
