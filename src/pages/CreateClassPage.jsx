import { useMemo, useState } from 'react'
import {
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Database,
  Link2,
  Plus,
  UsersRound,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { generateJoinCode, saveCreatedClass } from '../lib/localClasses'
import { getAuthSession } from '../lib/localAuth'
import { upsertClassMembership } from '../lib/localMemberships'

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
        className={'ui-control ui-control-md focus-ring w-full appearance-none pr-10 ' + (Icon ? 'pl-10' : '')}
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

function ClassPreview({ name, subject, institution, days, time }) {
  const hasSchedule = Boolean(days && time)

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <p className="ui-label text-muted">Preview</p>

      <div className="mt-3 flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[11px] bg-brand-soft text-brand">
          <Database size={21} strokeWidth={1.8} />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-ink">
            {name.trim() || 'Untitled class'}
          </h2>
          <p className="mt-0.5 truncate ui-meta text-muted">
            {subject || 'Subject can be added later'}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 ui-meta text-[#42516A]">
            <span className="inline-flex items-center gap-1.5">
              <UsersRound size={13.5} strokeWidth={1.8} />
              0 students
            </span>
            {institution.trim() ? (
              <span className="inline-flex items-center gap-1.5">
                <Building2 size={13.5} strokeWidth={1.8} />
                {institution.trim()}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-row bg-[#F8FAFD] px-3.5 py-3">
        <p className="ui-meta text-muted">Schedule</p>
        <p className="mt-0.5 ui-label text-[#34415B]">
          {hasSchedule ? days + ' · ' + time : 'Start whenever you’re ready'}
        </p>
      </div>
    </section>
  )
}

function AfterCreation() {
  const items = [
    [Link2, 'Invite learners', 'A class code and invite link are created automatically.'],
    [Check, 'Prepare later', 'Add resources and live-class setup after the class exists.'],
  ]

  return (
    <section className="app-panel-interactive rounded-panel border border-line bg-surface p-4 shadow-panel">
      <h2 className="ui-panel-title text-ink">After creation</h2>
      <div className="mt-3 space-y-3">
        {items.map(([Icon, title, detail]) => (
          <div key={title} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] bg-brand-soft text-brand">
              <Icon size={15.5} strokeWidth={1.9} />
            </span>
            <div>
              <p className="ui-label text-ink">{title}</p>
              <p className="mt-0.5 ui-meta text-muted">{detail}</p>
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
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [institution, setInstitution] = useState('')
  const [days, setDays] = useState('')
  const [time, setTime] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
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
      setMoreOpen(true)
      return
    }

    const session = getAuthSession()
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
    }

    saveCreatedClass(newClass)

    if (session?.userId) {
      upsertClassMembership({
        classId: newClass.id,
        classCode: joinCode,
        userId: session.userId,
        userName: session.name,
        role: 'owner',
        method: 'Class creator',
      })
    }

    navigate('/classes', { state: { createdClass: trimmedName } })
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <Link
          to="/classes"
          className="focus-ring inline-flex items-center gap-2 rounded-[7px] ui-label text-[#42516A] hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Classes
        </Link>

        <div className="mt-3">
          <h1 className="ui-page-title text-ink">Create a class.</h1>
          <p className="mt-1 ui-body text-muted">
            Name it now. Everything else can be added later.
          </p>
        </div>

        <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_320px] xl:items-start">
          <form
            onSubmit={handleSubmit}
            className="app-panel-interactive rounded-panel border border-line bg-surface p-5 shadow-panel"
            noValidate
          >
            <label className="block">
              <span className="ui-field-label">Class name *</span>
              <input
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (error) setError('')
                }}
                placeholder="e.g. DBMS Tuition"
                aria-invalid={Boolean(error && !name.trim())}
                className={'ui-control ui-control-md focus-ring w-full placeholder:text-muted ' + (error && !name.trim() ? 'border-danger' : '')}
                autoFocus
              />
              <span className="ui-field-help">Use a name learners will recognize.</span>
            </label>

            <label className="mt-4 block">
              <span className="ui-field-label">Subject</span>
              <SelectField
                id="subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                icon={Database}
              >
                <option value="">Add later</option>
                {subjectOptions.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </SelectField>
            </label>

            <button
              type="button"
              onClick={() => setMoreOpen((value) => !value)}
              aria-expanded={moreOpen}
              className="focus-ring mt-4 flex w-full items-center justify-between rounded-row border border-line bg-[#FBFCFE] px-3.5 py-3 text-left hover:bg-subtle"
            >
              <span>
                <span className="block ui-label text-ink">More setup</span>
                <span className="mt-0.5 block ui-meta text-muted">Institution and regular schedule</span>
              </span>
              <ChevronDown
                size={17}
                strokeWidth={1.8}
                className={'text-muted transition-transform ' + (moreOpen ? 'rotate-180' : '')}
              />
            </button>

            {moreOpen ? (
              <div className="app-panel-enter mt-4 border-t border-line pt-4">
                <label className="block">
                  <span className="ui-field-label">Institution</span>
                  <div className="relative">
                    <Building2
                      size={17}
                      strokeWidth={1.8}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-brand"
                    />
                    <input
                      value={institution}
                      onChange={(event) => setInstitution(event.target.value)}
                      placeholder="Optional"
                      className="ui-control ui-control-md focus-ring w-full pl-10 placeholder:text-muted"
                    />
                  </div>
                </label>

                <div className="mt-4">
                  <span className="ui-field-label">Regular schedule</span>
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
              </div>
            ) : null}

            {error ? <p role="alert" className="ui-field-error mt-3">{error}</p> : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => navigate('/classes')}
                className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
              >
                <Plus size={16} strokeWidth={2} />
                Create class
              </button>
            </div>
          </form>

          <div className="app-stagger space-y-3.5 xl:sticky xl:top-[84px]">
            <ClassPreview
              name={name}
              subject={subject}
              institution={institution}
              days={days}
              time={time}
            />
            <AfterCreation />
          </div>
        </div>
      </main>
    </WorkspaceShell>
  )
}

export default CreateClassPage
