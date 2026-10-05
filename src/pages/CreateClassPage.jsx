import { useMemo, useState } from 'react'
import {
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  Database,
  Eye,
  Info,
  Link2,
  Plus,
  UsersRound,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { classesPage } from '../data/classesPage'
import { teacherHome } from '../data/teacherHome'
import { generateJoinCode, saveCreatedClass } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { assignClassRole } from '../lib/localMemberships'

const scheduleDays = [
  { value: '', label: 'No regular schedule' },
  { value: 'Sun, Tue, Thu', label: 'Sun, Tue, Thu' },
  { value: 'Mon, Wed, Fri', label: 'Mon, Wed, Fri' },
  { value: 'Tue, Thu', label: 'Tue, Thu' },
  { value: 'Saturday', label: 'Saturday' },
]

const scheduleTimes = [
  { value: '', label: 'No regular time' },
  { value: '6:00 AM – 7:00 AM', label: '6:00 AM – 7:00 AM' },
  { value: '10:00 AM – 11:00 AM', label: '10:00 AM – 11:00 AM' },
  { value: '2:00 PM – 3:00 PM', label: '2:00 PM – 3:00 PM' },
  { value: '6:00 PM – 7:00 PM', label: '6:00 PM – 7:00 PM' },
  { value: '7:30 PM – 8:30 PM', label: '7:30 PM – 8:30 PM' },
]

function FieldLabel({ children, optional = false, htmlFor }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[12px] font-semibold leading-4 text-ink">
      {children}
      {optional ? <span className="ml-1 font-normal text-muted">(optional)</span> : <span className="ml-1 text-danger">*</span>}
    </label>
  )
}

function SelectField({ id, value, onChange, icon: Icon, children }) {
  return (
    <div className="relative">
      {Icon ? (
        <Icon
          size={17}
          strokeWidth={1.8}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-brand"
          aria-hidden="true"
        />
      ) : null}
      <select
        id={id}
        value={value}
        onChange={onChange}
        className={[
          'focus-ring h-10 w-full appearance-none rounded-control border border-line bg-surface pr-10 text-[12.5px] text-ink outline-none hover:border-line-strong',
          Icon ? 'pl-10' : 'pl-3.5',
        ].join(' ')}
      >
        {children}
      </select>
      <ChevronDown
        size={16}
        strokeWidth={1.8}
        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
    </div>
  )
}

function PageHeader() {
  return (
    <div>
      <Link
        to="/classes"
        className="ui-transition focus-ring inline-flex items-center gap-2 rounded-[7px] text-[12px] font-medium text-[#42516A] hover:text-brand"
      >
        <span aria-hidden="true">←</span>
        Back to Classes
      </Link>

      <h1 className="mt-3 text-[29px] font-semibold leading-[36px] tracking-[-0.035em] text-ink">
        Create Class
      </h1>
      <p className="mt-0.5 text-[12.5px] leading-5 text-muted">
        Set up a class in seconds. You can add students, resources and live-class settings later.
      </p>
    </div>
  )
}

function ClassPreview({ name, subject, institution, days, time }) {
  const hasSchedule = Boolean(days && time)
  const scheduleText = hasSchedule ? days + ' · ' + time : 'No regular schedule yet'

  return (
    <section className="rounded-panel border border-success/25 bg-success-soft/30 p-3.5 shadow-panel">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-success-soft text-success">
          <Eye size={17} strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold leading-6 text-ink">Class Preview</h2>
          <p className="mt-0.5 text-[11px] leading-4 text-muted">How this class will appear after creation.</p>
        </div>
      </div>

      <div className="mt-3 rounded-row border border-line bg-surface p-3">
        <div className="flex items-start gap-3">
          <span className="grid h-[62px] w-[62px] shrink-0 place-items-center rounded-[12px] bg-brand-soft text-brand">
            <Database size={28} strokeWidth={1.75} aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="truncate text-[18px] font-semibold leading-6 tracking-[-0.02em] text-ink">
                {name.trim() || 'Untitled class'}
              </h3>
              <span
                className={[
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-semibold',
                  hasSchedule ? 'bg-success-soft text-success-strong' : 'bg-brand-soft text-brand',
                ].join(' ')}
              >
                <span className={['h-2 w-2 rounded-full', hasSchedule ? 'bg-success' : 'bg-brand'].join(' ')} />
                {hasSchedule ? 'Upcoming' : 'Ready'}
              </span>
            </div>

            <p className="mt-1 text-[11.5px] leading-4 text-[#42516A]">{scheduleText}</p>

            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] leading-4 text-muted">
              <span className="inline-flex items-center gap-1.5">
                <UsersRound size={13} strokeWidth={1.8} aria-hidden="true" />
                0 students
              </span>
              {institution.trim() ? (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 size={13} strokeWidth={1.8} aria-hidden="true" />
                    {institution.trim()}
                  </span>
                </>
              ) : null}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-control bg-[#F5F7FB] px-3 py-2.5 text-[11px] text-muted">
          <Database size={15} strokeWidth={1.8} className="shrink-0 text-[#52617A]" aria-hidden="true" />
          <span>
            Subject:&nbsp;
            <span className="font-medium text-[#34415B]">{subject || 'Not selected'}</span>
          </span>
        </div>
      </div>
    </section>
  )
}

function QrGlyph() {
  return (
    <span className="grid h-9 w-9 grid-cols-3 gap-[2px] rounded-control bg-brand-soft p-2" aria-hidden="true">
      <span className="rounded-[1px] bg-brand" />
      <span className="rounded-[1px] bg-brand/25" />
      <span className="rounded-[1px] bg-brand" />
      <span className="rounded-[1px] bg-brand/25" />
      <span className="rounded-[1px] bg-brand" />
      <span className="rounded-[1px] bg-brand/25" />
      <span className="rounded-[1px] bg-brand" />
      <span className="rounded-[1px] bg-brand/25" />
      <span className="rounded-[1px] bg-brand" />
    </span>
  )
}

function JoinMethods() {
  const methods = [
    { label: 'Class Link', detail: 'Copy and share', icon: Link2 },
    { label: 'Class Code', detail: 'Students enter code', icon: Copy },
  ]

  return (
    <div className="rounded-row border border-line bg-[#FCFDFE] p-3">
      <div className="flex items-start gap-2.5">
        <UsersRound size={18} strokeWidth={1.9} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <div>
          <p className="text-[12.5px] font-semibold text-ink">How students join</p>
          <p className="mt-0.5 text-[10.5px] leading-4 text-muted">
            After creation, Kakshya generates a class link, join code and QR code.
          </p>
        </div>
      </div>

      <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
        {methods.map(({ label, detail, icon: Icon }) => (
          <div key={label} className="flex items-center gap-2 rounded-control bg-surface px-2.5 py-1.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
              <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-[10.5px] font-semibold text-ink">{label}</span>
              <span className="mt-0.5 block text-[9.5px] text-muted">{detail}</span>
            </span>
          </div>
        ))}

        <div className="flex items-center gap-2.5 rounded-control bg-surface px-2.5 py-2">
          <QrGlyph />
          <span>
            <span className="block text-[10.5px] font-semibold text-ink">QR Code</span>
            <span className="mt-0.5 block text-[9.5px] text-muted">Scan to join</span>
          </span>
        </div>
      </div>
    </div>
  )
}

function NextSteps() {
  const items = [
    {
      title: 'Class is created instantly',
      detail: 'You’ll return to Classes with your new class ready to open.',
    },
    {
      title: 'Get your join link, code and QR',
      detail: 'Share them with students whenever you are ready.',
    },
    {
      title: 'Set up live teaching when needed',
      detail: 'Connect the live-class provider later from the class settings.',
    },
    {
      title: 'Add material and start teaching',
      detail: 'Upload resources once and reuse them whenever this class meets.',
    },
  ]

  return (
    <section className="rounded-panel border border-line bg-surface p-3.5 shadow-panel">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-soft text-brand">
          <Check size={17} strokeWidth={2.1} aria-hidden="true" />
        </span>
        <h2 className="text-[17px] font-semibold leading-6 text-ink">What happens next?</h2>
      </div>

      <div className="relative mt-3 space-y-3">
        <span className="absolute bottom-5 left-[14px] top-5 w-px bg-brand/15" aria-hidden="true" />
        {items.map((item, index) => (
          <div key={item.title} className="relative flex gap-3">
            <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand">
              {index + 1}
            </span>
            <div className="pt-0.5">
              <p className="text-[12px] font-semibold leading-4 text-ink">{item.title}</p>
              <p className="mt-1 text-[10.5px] leading-[15px] text-muted">{item.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

function inferIcon(subject) {
  const value = subject.toLowerCase()
  if (value.includes('web')) return 'code'
  if (value.includes('c programming')) return 'terminal'
  if (value.includes('data structures')) return 'nodes'
  if (value.includes('database')) return 'database'
  return 'laptop'
}

function CreateClassPage() {
  const navigate = useNavigate()
  const session = getAuthSession()
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [institution, setInstitution] = useState('')
  const [days, setDays] = useState('')
  const [time, setTime] = useState('')
  const [error, setError] = useState('')

  const scheduleComplete = Boolean(days && time)
  const schedulePartial = Boolean(days || time) && !scheduleComplete

  const subjectOptions = useMemo(
    () => classesPage.subjects.filter((item) => item !== 'All Subjects'),
    [],
  )

  function handleSubmit(event) {
    event.preventDefault()
    const trimmedName = name.trim()

    if (!trimmedName) {
      setError('Enter a class name to continue.')
      return
    }

    if (schedulePartial) {
      setError('Choose both schedule days and a time, or leave both empty.')
      return
    }

    const joinCode = generateJoinCode()
    const newClass = {
      id: 'local-' + Date.now(),
      title: trimmedName,
      context: institution.trim() || 'Teacher class',
      subject: subject || 'No subject selected',
      students: 0,
      joinCode,
      icon: inferIcon(subject),
      state: scheduleComplete ? 'upcoming' : 'noSchedule',
      archived: false,
      nextLabel: scheduleComplete ? days + ' · ' + time : undefined,
      nextTopic: subject || 'Class ready',
      createdLocally: true,
      ownerUserId: session?.userId || '',
      ownerName: session?.name || 'Class owner',
    }

    saveCreatedClass(newClass)

    if (session?.userId) {
      assignClassRole({
        classId: newClass.id,
        classCode: newClass.joinCode,
        userId: session.userId,
        userName: session.name,
        username: session.username,
        role: 'owner',
        method: 'Created class',
      })
    }

    navigate('/classes', { state: { createdClass: trimmedName } })
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <div className="mx-auto max-w-[1500px] px-4 pb-6 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <PageHeader />

        <div className="mt-4 grid gap-3.5 xl:grid-cols-[minmax(0,1.12fr)_minmax(340px,.88fr)] xl:items-start">
          <form
            onSubmit={handleSubmit}
            className="rounded-panel border border-line bg-surface p-4 shadow-panel"
            noValidate
          >
            <div>
              <FieldLabel htmlFor="class-name">Class Name</FieldLabel>
              <input
                id="class-name"
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (error) setError('')
                }}
                placeholder="e.g. DBMS Tuition"
                aria-invalid={Boolean(error && !name.trim())}
                aria-describedby={error ? 'class-form-error' : 'class-name-help'}
                className={[
                  'focus-ring h-10 w-full rounded-control border bg-surface px-3.5 text-[13px] text-ink outline-none placeholder:text-muted hover:border-line-strong',
                  error && !name.trim() ? 'border-danger' : 'border-line',
                ].join(' ')}
                autoFocus
              />
              <p id="class-name-help" className="mt-1 text-[10.5px] leading-4 text-muted">
                Use a clear name students will recognize.
              </p>
            </div>

            <div className="mt-3.5">
              <FieldLabel htmlFor="subject" optional>Subject</FieldLabel>
              <SelectField
                id="subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                icon={Database}
              >
                <option value="">Select a subject</option>
                {subjectOptions.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </SelectField>
            </div>

            <div className="mt-4">
              <FieldLabel htmlFor="institution" optional>Institution</FieldLabel>
              <div className="relative">
                <Building2
                  size={17}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-brand"
                  aria-hidden="true"
                />
                <input
                  id="institution"
                  type="text"
                  value={institution}
                  onChange={(event) => setInstitution(event.target.value)}
                  placeholder="e.g. Kathmandu Engineering College"
                  className="focus-ring h-10 w-full rounded-control border border-line bg-surface pl-10 pr-3.5 text-[12.5px] text-ink outline-none placeholder:text-muted hover:border-line-strong"
                />
              </div>
            </div>

            <div className="mt-4">
              <FieldLabel htmlFor="schedule-days" optional>Schedule</FieldLabel>
              <div className="mb-2 flex items-center gap-2 text-[10.5px] leading-4 text-muted">
                <CalendarDays size={14} strokeWidth={1.8} aria-hidden="true" />
                Add a regular class time now, or skip it and start whenever you need.
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <SelectField
                  id="schedule-days"
                  value={days}
                  onChange={(event) => {
                    setDays(event.target.value)
                    if (error) setError('')
                  }}
                  icon={CalendarDays}
                >
                  {scheduleDays.map((item) => (
                    <option key={item.label} value={item.value}>{item.label}</option>
                  ))}
                </SelectField>

                <SelectField
                  id="schedule-time"
                  value={time}
                  onChange={(event) => {
                    setTime(event.target.value)
                    if (error) setError('')
                  }}
                  icon={Clock3}
                >
                  {scheduleTimes.map((item) => (
                    <option key={item.label} value={item.value}>{item.label}</option>
                  ))}
                </SelectField>
              </div>
            </div>

            <div className="mt-4 flex gap-2.5 rounded-row border border-brand/15 bg-brand-soft/50 p-3">
              <Info size={18} strokeWidth={1.9} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
              <p className="text-[10.5px] leading-[15px] text-[#42516A]">
                <span className="font-semibold text-brand">Live-class setup and student invitations can wait.</span>
                {' '}Create the class first, then configure the provider and invite students from the class page.
              </p>
            </div>

            <div className="mt-3">
              <JoinMethods />
            </div>

            {error ? (
              <div
                id="class-form-error"
                role="alert"
                className="mt-3 rounded-control border border-danger/20 bg-danger-soft px-3 py-2.5 text-[11px] font-medium text-danger-strong"
              >
                {error}
              </div>
            ) : null}

            <div className="mt-3 grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_150px]">
              <button
                type="submit"
                className="ui-transition focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[13px] font-semibold text-white shadow-[0_5px_14px_rgba(21,94,239,0.16)] hover:bg-brand-strong"
              >
                <Plus size={17} strokeWidth={2} aria-hidden="true" />
                Create Class
              </button>
              <button
                type="button"
                onClick={() => navigate('/classes')}
                className="ui-transition focus-ring h-10 rounded-control border border-line bg-surface px-4 text-[12.5px] font-semibold text-[#34415B] hover:bg-subtle"
              >
                Cancel
              </button>
            </div>
          </form>

          <div className="space-y-3.5 xl:sticky xl:top-[84px]">
            <ClassPreview
              name={name}
              subject={subject}
              institution={institution}
              days={days}
              time={time}
            />
            <NextSteps />
          </div>
        </div>
      </div>
    </AppShell>
  )
}

export default CreateClassPage
