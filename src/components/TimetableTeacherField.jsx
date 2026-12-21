import { useId } from 'react'

export default function TimetableTeacherField({ index, picker, value, disabled, onChange }) {
  const hintId = useId()
  const { assigned, available, busy, error, assign, manage, refresh } = picker
  const missing = value && !assigned.some((teacher) => String(teacher.id) === value)
  const empty = !assigned.length && !available.length
  const choose = (event) => {
    const next = event.target.value
    if (next.startsWith('assign:')) {
      const member = available.find((person) => 'assign:' + person.membership_id === next)
      if (member && !busy && !error) assign(member.membership_id, onChange)
      return
    }
    onChange(next)
  }

  return <div className="min-w-0">
    <label className="block text-[11px] font-semibold text-[#52647C]">
      Teacher
      <select aria-label={'Lesson ' + (index + 1) + ' teacher'} required value={value}
        disabled={disabled || busy || empty || Boolean(error)}
        aria-describedby={empty || error || missing ? hintId : undefined}
        className="focus-ring mt-1 min-h-10 w-full min-w-0 rounded-lg border border-[#D9E3F0] bg-white px-2.5 text-[13px] text-ink disabled:bg-subtle"
        onChange={choose}>
        <option value="">{busy ? 'Updating teachers…' : error ? 'Refresh teachers' : empty ? 'No eligible teachers' : 'Choose teacher'}</option>
        {missing && <option disabled value={value}>Previously assigned teacher (unavailable)</option>}
        {assigned.map((teacher) => <option key={teacher.id} value={teacher.id}>
          {teacher.name || teacher.display_name || teacher.username}
        </option>)}
        {available.length > 0 && <optgroup label="Assign to this class">
          {available.map((person) => <option key={person.membership_id} value={'assign:' + person.membership_id}>
            {person.name || person.username}
          </option>)}
        </optgroup>}
      </select>
    </label>
    {(empty || error || missing) && <p id={hintId} className="mt-1.5 text-xs text-muted">
      {error ? 'Could not refresh the class roster.' : empty
        ? 'Check class assignments and teaching access.' : 'Choose another teacher for this lesson.'}
      {empty && !error && <button type="button" onClick={manage} disabled={disabled || busy}
        className="focus-ring ml-1 font-semibold text-brand underline">Manage teachers</button>}
      {refresh && <button type="button" onClick={refresh} disabled={disabled || busy}
        className="focus-ring ml-1 font-semibold text-brand underline">Refresh teachers</button>}
    </p>}
  </div>
}
