import { useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ChevronDown,
  Clock3,
  Database,
  Plus,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { createClass } from '../lib/classroomsApi'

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

function SelectField({ id, value, onChange, icon: Icon, invalid = false, describedBy = '', children }) {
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
        aria-invalid={invalid}
        aria-describedby={describedBy || undefined}
        className={'ui-control ui-control-md ui-control-trailing focus-ring w-full appearance-none ' + (Icon ? 'ui-control-leading' : '')}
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

function CreateClassPage() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('')
  const [institution, setInstitution] = useState('')
  const [days, setDays] = useState('')
  const [time, setTime] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const creatingRef = useRef(false)

  const scheduleComplete = Boolean(days && time)
  const schedulePartial = Boolean(days || time) && !scheduleComplete

  const subjectOptions = useMemo(
    () => classesPage.subjects.filter((item) => item !== 'All Subjects'),
    [],
  )

  async function handleSubmit(event) {
    event.preventDefault()
    if (creatingRef.current || busy) return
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

    creatingRef.current = true
    setBusy(true)
    setError('')
    try {
      const result = await createClass({
        name: trimmedName,
        subject,
        institution: institution.trim(),
        scheduleDays: days,
        scheduleTime: time,
      })
      if (!result.ok || !result.classItem?.id) {
        setError(result.error || 'Kakshya did not confirm that your class was created. Please try again.')
        return
      }
      navigate('/classes/' + result.classItem.id, {
        replace: true,
        state: { newlyCreatedClassId: result.classItem.id },
      })
    } catch {
      setError('Could not reach Kakshya. Check your connection and try again.')
    } finally {
      creatingRef.current = false
      setBusy(false)
    }
  }

  return (
    <WorkspaceShell>
      <main className="app-page-enter ui-container-reading ui-page">
        <Link
          to="/classes"
          className="focus-ring inline-flex items-center gap-2 rounded-[7px] ui-label text-[#42516A] hover:text-brand"
        >
          <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
          <span>Classes</span>
        </Link>

        <div className="mt-4">
          <p className="ui-label text-muted">Teaching</p>
          <h1 className="mt-1 ui-page-title text-ink">Create a class.</h1>
          <p className="mt-1 max-w-[620px] ui-body text-muted">
            Give the class a name. You can invite learners, add materials, and prepare live sessions afterward.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-6"
          noValidate
        >
          <div className="grid gap-4">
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
                className={'ui-control ui-control-lg focus-ring w-full placeholder:text-muted ' + (error && !name.trim() ? 'border-danger' : '')}
              />
              <span className="ui-field-help">Use a name learners will recognize immediately.</span>
            </label>

            <label className="block">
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
          </div>

          <button
            type="button"
            onClick={() => setMoreOpen((value) => !value)}
            aria-expanded={moreOpen}
            className="focus-ring mt-5 flex w-full items-center justify-between rounded-row border border-line bg-[#FBFCFE] px-4 py-3.5 text-left hover:bg-subtle"
          >
            <span>
              <span className="block ui-label text-ink">Optional setup</span>
              <span className="mt-0.5 block ui-meta text-muted">Institution and a regular schedule</span>
            </span>
            <ChevronDown
              size={18}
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
                    className="ui-control ui-control-md ui-control-leading focus-ring w-full placeholder:text-muted"
                  />
                </div>
              </label>

              <div className="mt-4">
                <span className="ui-field-label">Regular schedule</span>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <SelectField
                    id="schedule-days"
                    value={days}
                    invalid={schedulePartial}
                    describedBy="schedule-validation"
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
                    invalid={schedulePartial}
                    describedBy="schedule-validation"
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
                <p id="schedule-validation" role={schedulePartial ? 'alert' : undefined}
                  className={schedulePartial ? 'ui-field-error mt-2' : 'ui-field-help'}>
                  {schedulePartial
                    ? 'Choose both schedule days and a time, or clear both.'
                    : 'Leave both empty if the class does not follow a fixed schedule.'}
                </p>
              </div>
            </div>
          ) : null}

          {error ? <p role="alert" className="ui-field-error mt-4">{error}</p> : null}

          <div className="mt-6 flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="ui-meta text-muted">
              A class code and invite link are created automatically.
            </p>
            <div className="flex gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={() => navigate('/classes')}
                className="ui-control ui-control-md ui-button focus-ring flex-1 bg-white text-[#42516A] hover:bg-subtle sm:flex-none"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !name.trim() || schedulePartial}
                aria-busy={busy}
                className="ui-control ui-control-md ui-button focus-ring flex-1 border-brand bg-brand text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
              >
                <Plus size={16} strokeWidth={2} />
                {busy ? 'Creating…' : 'Create class'}
              </button>
            </div>
          </div>
        </form>
      </main>
    </WorkspaceShell>
  )
}

export default CreateClassPage
