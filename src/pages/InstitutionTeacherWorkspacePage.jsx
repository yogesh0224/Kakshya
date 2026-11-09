import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, BookOpen, Building2, Camera, CalendarDays, CheckCircle2,
  FolderOpen, Loader2, LockKeyhole, RefreshCw, Settings, ShieldCheck, X,
} from 'lucide-react'
import WorkspaceShell from '../components/WorkspaceShell'
import { getInstitutionTeacherWorkspace } from '../lib/institutionApi'

const tabs = [
  { id: 'home', label: 'Home', icon: Building2 },
  { id: 'classes', label: 'My classes', icon: BookOpen },
  { id: 'library', label: 'Library', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
]

function validActivationUrl(text) {
  try {
    const url = new URL(text)
    const token = url.searchParams.get('challenge')
    return url.origin === window.location.origin
      && url.pathname === '/classroom/activate'
      && typeof token === 'string' && token.length >= 32 && token.length <= 256
      ? '/classroom/activate?challenge=' + encodeURIComponent(token)
      : ''
  } catch {
    return ''
  }
}

function ScanQr({ onClose }) {
  const videoRef = useRef(null)
  const navigate = useNavigate()
  const [problem, setProblem] = useState('')
  const [working, setWorking] = useState(true)
  useEffect(() => {
    let running = true
    let stream = null
    let frame = 0
    let busy = false
    async function start() {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
        if (running) { setProblem('Use your phone camera to scan the QR on the board.'); setWorking(false) }
        return
      }
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: 'environment' },
        })
        if (!running) { stream.getTracks().forEach((track) => track.stop()); return }
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        setWorking(false)
        async function scan() {
          if (!running) return
          if (!busy && videoRef.current?.readyState >= 2) {
            busy = true
            try {
              const result = await detector.detect(videoRef.current)
              for (const item of result) {
                const destination = validActivationUrl(item.rawValue || '')
                if (destination && running) {
                  running = false
                  stream?.getTracks().forEach((track) => track.stop())
                  navigate(destination)
                  return
                }
              }
            } catch { /* Unsupported frame: continue scanning. */ }
            busy = false
          }
          if (running) frame = window.requestAnimationFrame(scan)
        }
        frame = window.requestAnimationFrame(scan)
      } catch {
        stream?.getTracks().forEach((track) => track.stop())
        if (running) { setProblem('Camera unavailable. Scan the board QR using your phone camera.'); setWorking(false) }
      }
    }
    void start()
    return () => {
      running = false
      window.cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [navigate])

  return <div className="mt-4 rounded-xl border border-line bg-subtle p-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-[15px] font-semibold text-ink">Scan classroom QR</h3>
      <button type="button" onClick={onClose} aria-label="Close scanner"
        className="focus-ring grid h-11 w-11 place-items-center rounded-lg border border-line bg-white"><X size={18}/></button>
    </div>
    {working && <p role="status" className="mt-3 flex gap-2 text-[13px] text-muted"><Loader2 size={16} className="animate-spin"/> Starting camera…</p>}
    {problem ? <p role="status" className="mt-3 text-[13px] text-muted">{problem}</p> : null}
    {!problem && <video ref={videoRef} playsInline muted autoPlay
      aria-label="Camera view for classroom QR scanning"
      className="mt-3 max-h-[320px] w-full rounded-lg bg-black object-contain"/>}
    <p className="mt-2 text-[12px] text-muted">Approve only when the class and room match the board.</p>
  </div>
}

function TeacherClassList({ classes }) {
  if (!classes.length) return <p className="text-[13px] text-muted">No active classes are assigned to you here.</p>
  return <div className="divide-y divide-line">
    {classes.map((entry) => <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-ink">{entry.name}</p>
        <p className="mt-1 text-[12px] text-muted">
          {[entry.subject, (entry.rooms || []).map((room) => room.name).join(', ')].filter(Boolean).join(' · ') || 'Classroom'}
        </p>
      </div>
      <Link to={'/classes/' + encodeURIComponent(entry.id)}
        className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-brand">
        Open class <ArrowRight size={16}/>
      </Link>
    </div>)}
  </div>
}

export default function InstitutionTeacherWorkspacePage() {
  const { orgId } = useParams()
  const [params, setParams] = useSearchParams()
  const activeTab = tabs.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'home'
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [scanner, setScanner] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let alive = true
    setLoading(true); setData(null); setError('')
    void getInstitutionTeacherWorkspace(orgId).then((result) => {
      if (!alive) return
      setLoading(false)
      if (result.ok) setData(result.data)
      else setError(result.error || 'Cannot load your institution workspace.')
    })
    return () => { alive = false }
  }, [orgId, revision])

  const showTab = (id) => {
    setScanner(false)
    setParams({ tab: id }, { replace: true })
  }

  return <WorkspaceShell mode="study" label={data?.display_name || 'Institution teaching'}>
    <main className="app-page-enter ui-container-standard ui-page pb-14">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[12px] font-medium text-brand"><Building2 size={16}/> Institution workspace</p>
          <h1 className="mt-2 text-[27px] font-semibold tracking-tight text-ink">{data?.display_name || 'My institution'}</h1>
        </div>
        <button type="button" aria-label="Refresh institution workspace"
          onClick={() => setRevision((x) => x + 1)}
          className="focus-ring flex min-h-11 items-center gap-2 rounded-xl border border-line bg-white px-4 text-[13px] font-semibold text-ink"><RefreshCw size={16}/> Refresh</button>
      </header>

      <nav aria-label="Institution teacher sections" className="mt-6 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button"
          onClick={() => showTab(id)} aria-current={id === activeTab ? 'page' : undefined}
          className={'focus-ring flex min-h-12 shrink-0 items-center gap-2 border-b-2 px-4 text-[14px] font-semibold ' +
            (id === activeTab ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-ink')}>
          <Icon size={17}/>{label}
        </button>)}
      </nav>

      {loading && <p role="status" className="mt-6 flex items-center gap-2 text-[13px] text-muted"><Loader2 size={18} className="animate-spin"/> Loading your classes…</p>}
      {error && <div role="alert" className="mt-6 rounded-xl border border-danger/30 bg-danger-soft p-4 text-[13px] text-danger-strong">{error}</div>}

      {data && activeTab === 'home' && <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-line bg-white p-5">
          <div className="flex items-center gap-3"><Camera size={20} className="text-brand"/>
            <h2 className="text-[17px] font-semibold text-ink">Start teaching</h2></div>
          <p className="mt-2 text-[13px] text-muted">Scan the QR shown on your classroom board, then approve the class on this phone.</p>
          <button type="button" onClick={() => setScanner((s) => !s)}
            className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-[14px] font-semibold text-white">
            <Camera size={17}/> {scanner ? 'Close scanner' : 'Scan classroom QR'}
          </button>
          {scanner && <ScanQr onClose={() => setScanner(false)}/>}
        </section>
        <section className="rounded-xl border border-line bg-white p-5">
          <div className="flex items-center gap-3"><LockKeyhole size={20} className="text-brand"/>
            <h2 className="text-[17px] font-semibold text-ink">My daily teaching PIN</h2></div>
          <p className="mt-2 text-[13px] font-semibold text-ink">{data.pin_status === 'issued' ? 'Issued for today' : 'Not issued for today'}</p>
          <p className="mt-2 text-[12px] text-muted">
            {data.pin_delivery_available
              ? 'Your private teaching PIN is available here.'
              : 'Individual PIN delivery is not yet available here. The shared board PIN cannot unlock private materials.'}
          </p>
          <p className="mt-3 flex items-center gap-2 text-[12px] text-muted"><ShieldCheck size={16}/> QR approval uses your personal account.</p>
        </section>
        <section className="rounded-xl border border-line bg-white p-5 lg:col-span-2">
          <h2 className="text-[17px] font-semibold text-ink">My assigned classes</h2>
          <div className="mt-2"><TeacherClassList classes={data.classes}/></div>
        </section>
        <section className="rounded-xl border border-line bg-white p-5 lg:col-span-2">
          <div className="flex items-center gap-2"><CalendarDays size={18} className="text-brand"/>
            <h2 className="text-[17px] font-semibold text-ink">Today's teaching windows</h2></div>
          {data.shifts?.length ? <div className="mt-3 divide-y divide-line">
            {data.shifts.map((window) => <div key={window.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="text-[14px] font-medium text-ink">
                {data.classes.find((item) => item.id === window.classroom_id)?.name || 'Class'} · {window.label}
              </span>
              <span className="text-[12px] text-muted">{window.status === 'active' ? 'Shift open' : 'Scheduled'}</span>
            </div>)}
          </div> : <p className="mt-2 text-[13px] text-muted">No teaching window set for today. Your coordinator can set one teaching day or several shifts.</p>}
        </section>
      </div>}

      {data && activeTab === 'classes' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="text-[17px] font-semibold text-ink">My classes</h2>
        <div className="mt-2"><TeacherClassList classes={data.classes}/></div>
      </section>}

      {data && activeTab === 'library' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <div className="flex items-center gap-3"><FolderOpen size={20} className="text-brand"/>
          <h2 className="text-[17px] font-semibold text-ink">Teaching library</h2></div>
        <p className="mt-3 text-[13px] text-muted">Prepare your resources on your personal device before class. Classroom boards cannot upload or edit materials.</p>
        <Link to="/library" className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold text-brand">
          Open my preparation library <ArrowRight size={16}/>
        </Link>
      </section>}

      {data && activeTab === 'settings' && <section className="mt-5 rounded-xl border border-line bg-white p-5">
        <h2 className="text-[17px] font-semibold text-ink">Institution account</h2>
        <p className="mt-2 text-[13px] text-muted">You're teaching at {data.display_name}. Your personal Kakshya account remains separate.</p>
        <Link to="/settings/profile" className="focus-ring mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-[13px] font-semibold text-brand">
          Account settings <ArrowRight size={16}/>
        </Link>
      </section>}
    </main>
  </WorkspaceShell>
}
