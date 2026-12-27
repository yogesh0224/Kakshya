import '../styles/WorkspaceTasks.css'
import { useMemo, useRef, useState } from 'react'
import {
  Building2,
  CalendarDays,
  ChevronDown,
  Clock3,
  Database,
  Plus,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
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
      navigate('/classes/' + result.classItem.id, { replace: true })
    } catch {
      setError('Could not reach Kakshya. Check your connection and try again.')
    } finally {
      creatingRef.current = false
      setBusy(false)
    }
  }

  return (
    <WorkspaceShell>
      <div className="app-page-enter ui-page workspace-task">
        <h1 className="ui-page-title text-ink">Create a class</h1>
        <form
          onSubmit={handleSubmit}
          className="task-form mt-5 rounded-panel border border-line bg-surface p-5 shadow-panel sm:p-6"
          noValidate
        >
          <div className="grid gap-4">
            <label className="block">
              <span className="ui-field-label">Class name *</span>
              <input
                type="text" required
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (error) setError('')
                }}
                placeholder="e.g. DBMS Tuition"
                aria-invalid={Boolean(error && !name.trim())}
                className={'ui-control ui-control-lg focus-ring w-full placeholder:text-muted ' + (error && !name.trim() ? 'border-danger' : '')}
              />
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
            className="task-toggle focus-ring mt-5 w-full border-t border-line pt-2 text-left ui-label text-ink"
          >
            <span>Institution and schedule <span className="font-normal text-muted">(optional)</span></span>
            <ChevronDown
              size={18}
              strokeWidth={1.8}
              className={'text-muted transition-transform ' + (moreOpen ? 'rotate-180' : '')}
            />
          </button>

          {moreOpen ? (
            <div className="task-fields mt-4">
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

          {!moreOpen && schedulePartial && <p role="alert" className="ui-field-error">Complete or clear the schedule.</p>}
          <div className="mt-4 border-t border-line pt-4 sm:flex sm:justify-end">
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
      </div>
    </WorkspaceShell>
  )
}

export default CreateClassPage
