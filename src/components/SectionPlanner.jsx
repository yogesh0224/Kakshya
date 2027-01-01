import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  X,
  Upload,
  Pencil,
  UsersRound,
  Check,
  Copy,
  Bell,
} from 'lucide-react'
import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut } from 'd3-ease'
import { academicDirectory } from '../lib/academicDirectory'
import { changeAcademics } from '../lib/institutionApi'
import { confirmAction } from '../lib/feedback'
import { weeklyLesson, rankedTeachers, overlaps, buildPeriods } from '../lib/sectionDay'
import '../styles/SectionPlanner.css'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  order = [6, 0, 1, 2, 3, 4]
const date = (x) => new Date(x + 'T12:00:00Z')
const add = (x, n) => new Date(+date(x) + 86400000 * n).toISOString().slice(0, 10)
const weekday = (x) => (date(x).getUTCDay() + 6) % 7
const format = (x) => date(x).toLocaleDateString('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const toggle = (a, x) => (a.includes(x) ? a.filter((i) => i !== x) : [...a, x])
const formValues = (f, k) => new FormData(f).getAll(k)
const validTeacher = (p) => p.assignment_eligibility?.allowed && p.assignment_eligibility.role === 'teacher'
const normalize = (x) => x.trim().toLowerCase()
const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
const upcoming = (date, time) => new Date(date + 'T' + time + ':00+05:45') > new Date()
function reveal(node) {
  if (
    !node ||
    document.documentElement.dataset.reducedMotion === 'true' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  const el = select(node).interrupt().style('opacity', 0).style('transform', 'translateY(6px)')
  el.transition()
    .duration(210)
    .ease(easeCubicOut)
    .style('opacity', 1)
    .style('transform', 'translateY(0px)')
    .on('end', () => el.style('transform', null))
  return () => el.interrupt().style('opacity', null).style('transform', null)
}
function Panel({ title, close, children, disabled, error, save, action, onSubmit }) {
  const ref = useRef()
  useLayoutEffect(() => {
    let d = ref.current
    d.showModal()
    let stop = reveal(d)
    return () => {
      stop?.()
      d.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="planner-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!disabled) onSubmit?.(e.currentTarget)
        }}
      >
        <div className="sp-bar">
          <h2 id="planner-title">{title}</h2>
          <button type="button" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
        {error && <p role="alert">{error}</p>}
        {save && (
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button type="submit" className="sp-primary" disabled={disabled || action === false}>
              {save}
            </button>
          </footer>
        )}
      </form>
    </dialog>
  )
}
function Teacher({
  teachers,
  value,
  change,
  busy = () => '',
  name = 'teacher',
  multiple = false,
  optional = false,
  regular,
}) {
  const list = rankedTeachers(teachers, busy, regular)
  return (
    <select name={name} required={!optional} multiple={multiple} value={value} onChange={change}>
      {!multiple && <option value="">{optional ? 'Leave uncovered' : 'Choose teacher'}</option>}
      {list.map((t) => (
        <option key={t.id} disabled={!!t.reason} value={t.id}>
          {t.name}
          {t.reason ? ' — ' + t.reason : t.familiar ? ' — teaches this section' : ''}
        </option>
      ))}
    </select>
  )
}
export default function SectionPlanner({
  overview,
  mode,
  sectionKey,
  selectSection,
  go,
  disabled,
  run,
  credentials,
}) {
  const { grades } = academicDirectory(overview),
    sections = grades.flatMap((g) => g.sections.map((s) => ({ ...s, label: g.name + ' · ' + s.name })))
  const a = overview.academics,
    s = sections.find((x) => x.id === sectionKey) || sections[0]
  const teachers = overview.members.filter(validTeacher),
    people = overview.members.filter((m) => m.role === 'student' && m.is_active)
  const subjects = sections.flatMap((g) => g.subjects),
    byId = new Map(subjects.map((c) => [c.id, c])),
    users = new Map(overview.members.map((m) => [m.id, m]))
  const name = (id) => users.get(id)?.name || 'Unassigned'
  const [dialog, open] = useState(null),
    [error, setError] = useState(''),
    [query, search] = useState(''),
    [filter, setFilter] = useState(''),
    [cells, setCells] = useState([]),
    [multi, setMulti] = useState(false)
  const [day, setDay] = useState(a.today),
    [daily, setDaily] = useState(true),
    [editing, edit] = useState(false)
  const [teacher, setTeacher] = useState(''),
    [destination, setDest] = useState(''),
    [subject, setSubject] = useState(''),
    [op, setOp] = useState('')
  const [raw, setRaw] = useState(''),
    [selected, pick] = useState([]),
    [term, find] = useState(''),
    [absDate, setAbsDate] = useState(a.today)
  const [shift, chooseShift] = useState('')
  const [board, setBoard] = useState(true)
  const [byTeacher, groupTeachers] = useState(false)
  const area = useRef()
  useLayoutEffect(() => reveal(area.current), [day, s?.id, mode, daily, editing])
  function show(d) {
    setError('')
    find('')
    setRaw('')
    pick([])
    setDest(s.id)
    setTeacher('')
    open(d)
  }
  function close() {
    if (!disabled) {
      open(null)
      setError('')
    }
  }
  async function commit(action, data, message, after) {
    if (disabled) return
    setError('')
    await run(
      async () => {
        let result = await changeAcademics(overview.id, {
          action,
          section: s.id,
          revision: a.revision,
          ...data,
        })
        if (!result.ok) setError(result.error)
        return result
      },
      message,
      (receipt) => {
        open(null)
        setCells([])
        setMulti(false)
        after?.()
        if (receipt.credentials?.length) credentials(receipt.credentials)
      },
    )
  }
  if (!s)
    return (
      <div className="sp">
        <p>Create a grade and section first.</p>
        <button className="sp-primary" onClick={() => go('academics')}>
          Open Academics
        </button>
      </div>
    )
  if (mode !== 'students' && !['owner', 'coordinator'].includes(overview.role))
    return <p>Only owners and coordinators manage teaching allocations and routines.</p>
  const plan = a.plans[s.id] || {},
    week = editing ? (plan.draft ?? plan.week ?? {}) : plan.week || {},
    times = a.times,
    ends = a.ends,
    shifts = [...new Set(a.shifts)],
    current = shifts.includes(shift) ? shift : shifts[0],
    indices = times.map((_, i) => i).filter((i) => a.shifts[i] === current)
  const regular = (section) =>
    new Set([
      ...section.teachers.map((t) => t.id),
      ...Object.values(a.plans[section.id]?.week || {}).flatMap((v) => weeklyLesson(v, byId).teachers),
    ])
  const picker = (
    <select
      aria-label="Section"
      value={s.id}
      onChange={(e) => {
        selectSection(e.target.value)
        setFilter('')
        search('')
        edit(false)
      }}
    >
      {sections.map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </select>
  )
  const common = { disabled, error, close }
  const enrolled = a.enrolled[s.id] || [],
    ids = new Set(enrolled.map((e) => e.user)),
    candidates = people.filter((p) => !ids.has(p.id))
  const shown = s.students.filter(
    (p) =>
      (!filter || byId.get(filter)?.classroom.students.some((m) => m.id === p.id)) &&
      [p.name, p.username, p.email].some((x) => x?.toLowerCase().includes(normalize(query))),
  )
  const target = sections.find((x) => x.id === destination) || s
  const access = (
    <div key={target.id}>
      <h3>Automatic access</h3>
      <div className="sp-row">
        {target.subjects
          .filter((v) => !v.elective)
          .map((c) => (
            <span className="sp-tag" key={c.id}>
              {c.name}
            </span>
          ))}
        {!target.subjects.some((c) => !c.elective) && (
          <small>Core subjects will be added automatically.</small>
        )}
      </div>
      {target.subjects.some((c) => c.elective) && <h3>Electives</h3>}
      {target.subjects
        .filter((c) => c.elective)
        .map((c) => (
          <label key={c.id} className="sp-check">
            <input
              type="checkbox"
              name="electives"
              value={c.id}
              defaultChecked={target === s && dialog?.row?.electives.includes(c.id)}
            />
            {c.name}
          </label>
        ))}
    </div>
  )
  function rows() {
    const seen = new Set(),
      known = new Map(
        people.flatMap((p) => [p.username, p.email, p.id].filter(Boolean).map((k) => [normalize(k), p])),
      )
    return raw
      .split(/\r?\n/)
      .filter((x) => x.trim())
      .map((line, i) => {
        const parts = line.split(line.includes('\t') ? '\t' : ',').map((x) => x.trim().replace(/^"|"$/g, ''))
        const login = normalize(parts.at(-1)),
          person = known.get(login),
          full = parts.length === 2 ? parts[0] : '',
          key = person?.id || login
        if (!i && /^(username|student id|login|email)$/i.test(login)) return null
        const reason = seen.has(key)
          ? 'Duplicate'
          : ids.has(key)
            ? 'Already enrolled'
            : parts.length > 2
              ? 'Check columns'
              : person
                ? 'Existing'
                : !full || full.length < 2 || !/^[-.\w+]{1,100}$/.test(login)
                  ? 'Check name or ID'
                  : 'New'
        if (['Existing', 'New'].includes(reason)) seen.add(key)
        return { login, person, name: person?.name || full, reason }
      })
      .filter(Boolean)
  }
  const review = dialog?.type === 'import' ? rows() : [],
    accepted = review.filter((r) => ['New', 'Existing'].includes(r.reason))
  function roster() {
    return (
      <>
        <div className="sp-bar">
          <div className="sp-row">
            {picker}
            <b>{s.students.length} students</b>
          </div>
          <div className="sp-row">
            <button className="sp-border" onClick={() => show({ type: 'import' })}>
              <Upload />
              Import roster
            </button>
            <button className="sp-primary" onClick={() => show({ type: 'add' })}>
              <Plus />
              Add students
            </button>
          </div>
        </div>
        <div className="sp-bar">
          <input
            aria-label="Find student"
            placeholder="Search name or login"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by subject">
            <option value="">All subjects</option>
            {s.subjects.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="sp-scroll">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Login</th>
                <th>Access</th>
                <th>Enrollment</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                let row = enrolled.find((r) => r.user === p.id),
                  links = s.subjects.filter((c) => c.classroom.students.some((m) => m.id === p.id))
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="sp-row">
                        <b className="sp-face">{initials(p.name)}</b>
                        <b>{p.name}</b>
                      </div>
                    </td>
                    <td>{p.username}</td>
                    <td>{links.length} subjects</td>
                    <td>{row ? 'Section' : 'Direct classes'}</td>
                    <td>
                      <button onClick={() => show({ type: 'student', p, row, links })}>
                        {row ? 'Manage' : 'Enroll'}
                        <ChevronRight />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!shown.length && <p>No matching students.</p>}
        {dialog?.type === 'student' && (
          <Panel
            {...common}
            title={dialog.p.name}
            save={dialog.row ? 'Save enrollment' : 'Enroll student'}
            onSubmit={(form) =>
              commit(
                'roster',
                {
                  members: [dialog.p.id],
                  section: target.id,
                  source: dialog.row ? s.id : null,
                  electives: formValues(form, 'electives'),
                },
                'Enrollment saved',
                () => {
                  selectSection(target.id)
                  setFilter('')
                },
              )
            }
          >
            <p>{dialog.links.map((c) => c.name).join(' · ') || 'No current subjects'}</p>
            {dialog.row && (
              <label>
                Section
                <select value={destination} onChange={(e) => setDest(e.target.value)}>
                  {sections.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {access}
            <p>Direct classroom assignments are preserved.</p>
            {dialog.row && (
              <button type="button" className="sp-danger" onClick={() => open({ ...dialog, type: 'remove' })}>
                Remove from section
              </button>
            )}
          </Panel>
        )}
        {dialog?.type === 'remove' && (
          <Panel
            {...common}
            title={'Remove ' + dialog.p.name + '?'}
            save="Remove"
            onSubmit={() =>
              commit('roster', { members: [dialog.p.id], remove: true }, 'Section enrollment removed')
            }
          >
            <p>Only access granted by this section will be removed.</p>
          </Panel>
        )}
        {dialog?.type === 'add' && (
          <Panel
            {...common}
            title={'Add students · ' + s.label}
            save={'Enroll ' + selected.length}
            action={selected.length > 0 && selected.length <= 100}
            onSubmit={(f) =>
              commit(
                'roster',
                { members: selected, electives: formValues(f, 'electives') },
                'Students enrolled',
              )
            }
          >
            <input
              aria-label="Search institution students"
              placeholder="Search students"
              value={term}
              onChange={(e) => find(e.target.value)}
            />
            <div className="sp-list">
              {candidates
                .filter((p) => normalize(p.name + ' ' + p.username).includes(normalize(term)))
                .map((p) => (
                  <label className="sp-check" key={p.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={() => pick(toggle(selected, p.id))}
                    />
                    {p.name} <small>{p.username}</small>
                  </label>
                ))}
            </div>
            <button type="button" onClick={() => show({ type: 'import' })}>
              New students or bulk import
            </button>
            {access}
          </Panel>
        )}
        {dialog?.type === 'import' && (
          <Panel
            {...common}
            title={'Import roster · ' + s.label}
            save={'Enroll ' + accepted.length}
            action={accepted.length > 0 && accepted.length <= 100}
            onSubmit={(f) =>
              commit(
                'roster',
                {
                  members: accepted.filter((r) => r.person).map((r) => r.person.id),
                  new: accepted.filter((r) => !r.person).map((r) => ({ name: r.name, login: r.login })),
                  electives: formValues(f, 'electives'),
                },
                'Roster imported',
              )
            }
          >
            <p>
              Paste up to 100 spreadsheet rows or select a CSV. Use a full name and unique login. Existing
              students match by login or email.
            </p>
            <input
              type="file"
              accept=".csv,.txt,.tsv"
              aria-label="Roster file"
              onChange={async (e) => {
                const f = e.target.files[0]
                if (f) setRaw(await f.text())
              }}
            />
            <textarea
              rows={4}
              aria-label="Roster rows"
              value={raw}
              placeholder="Name, Student ID"
              onChange={(e) => setRaw(e.target.value)}
            />
            {!!review.length && (
              <>
                <b>
                  {accepted.length} ready · {review.length - accepted.length} skipped
                </b>
                <div className="sp-list">
                  {review.map((r, i) => (
                    <div key={i} className="sp-bar">
                      {r.name} · {r.login}
                      <small>{r.reason}</small>
                    </div>
                  ))}
                </div>
              </>
            )}
            {accepted.length > 100 && <p role="alert">Use 100 rows or fewer.</p>}
            {accepted.some((r) => !r.person) && (
              <p>New accounts require a password change. Copy each temporary password after saving.</p>
            )}
            {access}
          </Panel>
        )}
      </>
    )
  }
  function matrix() {
    const names = [...new Set(subjects.map((c) => c.name))].sort()
    const visible = sections.filter((x) => normalize(x.label).includes(normalize(query)))
    return (
      <>
        <div className="sp-bar">
          <h2>Teaching allocation</h2>
          <div className="sp-row">
            <button className="sp-border" onClick={() => show({ type: 'load' })}>
              <UsersRound />
              Workload
            </button>
            <button
              className="sp-border"
              onClick={() => {
                setMulti(!multi)
                setCells([])
              }}
            >
              {multi ? 'Cancel' : 'Select multiple'}
            </button>
            {multi && (
              <button
                className="sp-primary"
                disabled={!cells.length || cells.length > 100}
                onClick={() => show({ type: 'assign' })}
              >
                Assign ({cells.length})
              </button>
            )}
          </div>
        </div>
        <div className="sp-bar">
          <input
            placeholder="Filter grade or section"
            aria-label="Filter sections"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button onClick={() => go('people')}>
            Manage teachers
            <ChevronRight />
          </button>
        </div>
        <div className="sp-scroll">
          <table className="sp-matrix">
            <thead>
              <tr>
                <th>Subject</th>
                {visible.map((x) => (
                  <th key={x.id}>{x.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {names.map((n) => (
                <tr key={n}>
                  <td>
                    <b>{n}</b>
                  </td>
                  {visible.map((x) => {
                    const c = x.subjects.find((y) => y.name === n)
                    return (
                      <td key={x.id}>
                        {!c ? (
                          '—'
                        ) : (
                          <button
                            disabled={disabled || c.classroom.status !== 'active'}
                            aria-pressed={cells.includes(c.id)}
                            onClick={() => {
                              if (multi) setCells(toggle(cells, c.id))
                              else {
                                setCells([c.id])
                                show({ type: 'assign' })
                                setTeacher(c.lead || '')
                              }
                            }}
                          >
                            {cells.includes(c.id) && <Check />}
                            {name(c.lead)}
                          </button>
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Choose a regular teacher per subject. Use Routine for one-day changes. Separately assigned
          co-teachers keep their access.
        </p>
        {dialog?.type === 'assign' && (
          <Panel
            {...common}
            title="Assign regular teacher"
            save="Save allocation"
            onSubmit={() => commit('allocate', { teacher, class_ids: cells }, 'Teaching allocation saved')}
          >
            <div className="sp-list">
              {cells.map((id) => (
                <p key={id}>{byId.get(id)?.classroom.name}</p>
              ))}
            </div>
            <input
              placeholder="Search teachers"
              aria-label="Search teachers"
              value={term}
              onChange={(e) => {
                find(e.target.value)
                setTeacher('')
              }}
            />
            <label>
              Teacher
              <Teacher
                teachers={teachers.filter((t) => normalize(t.name).includes(normalize(term)))}
                value={teacher}
                change={(e) => setTeacher(e.target.value)}
              />
            </label>
          </Panel>
        )}
        {dialog?.type === 'load' && (
          <Panel {...common} title="Weekly workload">
            <table>
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th>Sections</th>
                  <th>Periods</th>
                </tr>
              </thead>
              <tbody>
                {teachers.map((t) => (
                  <tr key={t.id}>
                    <td>{t.name}</td>
                    <td>{sections.filter((c) => regular(c).has(t.id)).length}</td>
                    <td>
                      {
                        Object.values(a.plans)
                          .flatMap((p) => Object.values(p.week))
                          .filter((id) => weeklyLesson(id, byId).teachers.includes(t.id)).length
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
      </>
    )
  }

  function entry(section, date, slot, template = false) {
    const plan = a.plans[section.id] || {},
      override = plan.changes?.[date + ':' + slot]
    if (!template && override) return { ...override, changed: true }
    if (!template && plan.starts && date < plan.starts) return null
    return weeklyLesson((template ? week : plan.week)?.[weekday(date) + ':' + slot], byId)
  }
  function busy(id, date, slot, skip, ignore = -1, other = skip) {
    if (a.absences[date]?.includes(id)) return 'Absent'
    if (
      a.reservations?.some(
        (r) =>
          r.teacher === id &&
          r.start < ends[slot] &&
          r.end > times[slot] &&
          (r.date
            ? r.date === date
            : r.days.includes(weekday(date)) &&
              r.first <= date &&
              (!r.last || date <= r.last) &&
              !r.skip.includes(date)),
      )
    )
      return 'Board timetable'
    return (
      sections.find((c) =>
        times.some(
          (_, i) =>
            !(c.id === skip && i === slot) &&
            !(c.id === other && i === ignore) &&
            overlaps(times, ends, slot, i) &&
            entry(c, date, i)?.teachers.includes(id),
        ),
      )?.label || ''
    )
  }
  function lesson(x, slot, section = s) {
    selectSection(section.id)
    const v = entry(section, x, slot, editing)
    setSubject(v?.subject || '')
    setOp(v && !v.cancel ? 'Replace teacher' : 'Add lesson')
    show({ type: editing ? 'slot' : 'day', x, slot, v })
    if (editing) setTeacher(v?.teachers[0] || '')
  }
  function draft(next) {
    commit('draft', { week: next }, 'Draft saved')
  }
  function swap(e, key) {
    e.preventDefault()
    e.currentTarget.classList.remove('over')
    const source = e.dataTransfer.getData('application/x-kakshya-period')
    if (!week[source] || source === key) return
    const next = { ...week, [key]: week[source] }
    if (week[key]) next[source] = week[key]
    else delete next[source]
    draft(next)
  }
  function period(x, i) {
    const key = weekday(x) + ':' + i,
      v = entry(s, x, i, editing),
      c = byId.get(v?.subject)
    const color = c ? s.subjects.indexOf(c) % 6 : 0
    const conflict =
      editing &&
      c &&
      sections.find((other) => {
        return times.some((_, j) => {
          if ((other.id === s.id && i === j) || !overlaps(times, ends, i, j)) return false
          const otherWeek = other.id === s.id ? week : a.plans[other.id]?.week
          const otherLesson = weeklyLesson(otherWeek?.[weekday(x) + ':' + j], byId)
          return (
            otherLesson &&
            (other.id === s.id ||
              v.teachers.some((t) => otherLesson.teachers.includes(t)) ||
              (s.room && normalize(s.room) === normalize(other.room)))
          )
        })
      })
    const blocked = !editing && !upcoming(x, times[i])
    return (
      <td
        key={x}
        className={x === a.today && !editing ? 'today' : ''}
        onDragOver={(e) => {
          if (editing) {
            e.preventDefault()
            e.currentTarget.classList.add('over')
          }
        }}
        onDragLeave={(e) => e.currentTarget.classList.remove('over')}
        onDrop={(e) => editing && swap(e, key)}
      >
        <button
          className={
            c
              ? 'sp-slot tone' +
                color +
                (conflict ? ' sp-conflict' : '') +
                (v.changed ? ' changed' : '') +
                (v.cancel ? ' cancelled' : '')
              : 'sp-free'
          }
          draggable={!!c && editing && !disabled}
          onDragStart={(e) => e.dataTransfer.setData('application/x-kakshya-period', key)}
          onClick={() => lesson(x, i)}
          disabled={disabled || blocked}
          title={blocked ? 'Past period' : days[weekday(x)] + ' ' + times[i]}
        >
          {c ? (
            <>
              <b>{c.name}</b>
              <small>
                {conflict
                  ? 'Conflict · ' + conflict.label
                  : v.cancel
                    ? 'Cancelled'
                    : v.teachers.map((t) => name(t)).join(' + ') || 'Uncovered'}
              </small>
            </>
          ) : (
            <>
              <Plus />
              <span className="sr-only">Add period</span>
            </>
          )}
        </button>
      </td>
    )
  }
  function dayGrid() {
    const lessons = indices.map((i) =>
      sections.map((section) => ({ section, value: entry(section, day, i) })),
    )
    return (
      <table className="sp-day">
        <thead>
          <tr>
            <th>{byTeacher ? 'Teacher' : 'Section'}</th>
            {indices.map((i) => (
              <th key={i}>
                {times[i]} – {ends[i]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(byTeacher ? teachers : sections).map((row, n) => (
            <tr key={row.id}>
              <th scope="row">
                {byTeacher ? row.name : row.label}
                <small>{byTeacher ? a.absences[day]?.includes(row.id) && 'Absent' : row.room}</small>
              </th>
              {indices.map((i, j) => {
                const cell = byTeacher
                  ? lessons[j].find((r) => r.value?.teachers.includes(row.id))
                  : lessons[j][n]
                const v = cell?.value
                return (
                  <td key={i}>
                    {cell ? (
                      <button
                        disabled={disabled || !upcoming(day, times[i])}
                        onClick={() => lesson(day, i, cell.section)}
                        className={v && !v.cancel && !v.teachers.length ? 'uncovered' : ''}
                      >
                        {v ? (
                          <>
                            {byId.get(v.subject)?.name}
                            <small>
                              {v.cancel
                                ? 'Cancelled'
                                : byTeacher
                                  ? cell.section.label
                                  : v.teachers.map(name).join(' + ') || 'Needs cover'}
                            </small>
                            {v.changed && <small>Changed</small>}
                          </>
                        ) : (
                          <span aria-label={'Add lesson at ' + times[i]}>+</span>
                        )}
                      </button>
                    ) : (
                      '—'
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
  function routine() {
    const start = add(day, -((weekday(day) + 1) % 7)),
      dates = order.map((_, i) => add(start, i))
    const identical = order.every((d) =>
      times.every((_, i) => JSON.stringify(week[d + ':' + i]) === JSON.stringify(week['6:' + i])),
    )
    const slots = Object.keys(week).length
    return (
      <>
        <div className="sp-bar">
          <div className="sp-row">
            {!board && picker}
            {shifts.length > 1 && (
              <select aria-label="Shift" value={current} onChange={(e) => chooseShift(e.target.value)}>
                {shifts.map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            )}
            {editing ? (
              <span className="sp-tag">Weekly draft</span>
            ) : (
              <div className="sp-switch">
                {['All classes', 'Week', 'Day'].map((l, i) => (
                  <button
                    key={l}
                    aria-pressed={i === 0 ? board : !board && daily === (i === 2)}
                    onClick={() => {
                      setBoard(i === 0)
                      setDaily(i !== 1)
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="sp-row">
            {editing ? (
              <>
                <button
                  onClick={async () => {
                    if (!plan.draft) return edit(false)
                    if (await confirmAction('Discard this draft? The published timetable stays in place.'))
                      commit('discard', {}, 'Draft discarded', () => edit(false))
                  }}
                >
                  Discard
                </button>
                <button className="sp-border" onClick={() => show({ type: 'copy' })}>
                  <Copy />
                  Repeat day
                </button>
                <button className="sp-primary" disabled={disabled} onClick={() => show({ type: 'publish' })}>
                  <Check />
                  Publish
                </button>
              </>
            ) : (
              <>
                <button onClick={() => show({ type: 'times' })}>Class timings</button>
                <button
                  className="sp-border"
                  onClick={() => {
                    setAbsDate(day)
                    show({ type: 'absence' })
                  }}
                >
                  <UsersRound />
                  Mark absence
                </button>
                <button
                  className="sp-primary"
                  onClick={() => {
                    setBoard(false)
                    setDaily(false)
                    edit(true)
                  }}
                >
                  <Pencil />
                  {plan.draft ? 'Resume draft' : 'Edit routine'}
                </button>
              </>
            )}
          </div>
        </div>
        <div className="sp-bar">
          {editing ? (
            <small>Drag to swap · Select a period to edit</small>
          ) : (
            <div className="sp-row">
              <button
                aria-label="Previous"
                disabled={daily ? day <= a.today : start <= a.today}
                onClick={() =>
                  setDay(add(day, daily ? -1 : -7) < a.today ? a.today : add(day, daily ? -1 : -7))
                }
              >
                <ChevronLeft />
              </button>
              <b>
                {daily ? days[weekday(day)] + ', ' + format(day) : format(start) + ' – ' + format(dates[5])}
              </b>
              <button aria-label="Next" onClick={() => setDay(add(day, daily ? 1 : 7))}>
                <ChevronRight />
              </button>
              <button
                className="sp-border"
                onClick={() => {
                  setDay(a.today)
                  setDaily(true)
                }}
              >
                Today
              </button>
            </div>
          )}
          {board && (
            <div className="sp-switch">
              <button aria-pressed={!byTeacher} onClick={() => groupTeachers(false)}>
                By class
              </button>
              <button aria-pressed={byTeacher} onClick={() => groupTeachers(true)}>
                By teacher
              </button>
            </div>
          )}
          {daily ? (
            <input
              type="date"
              value={day}
              aria-label="Date"
              min={a.today}
              onChange={(e) => {
                if (e.target.value >= a.today) setDay(e.target.value)
              }}
            />
          ) : (
            <div className="sp-row">
              <small>{slots} periods</small>
              {!!slots && <span className="sp-tag">{identical ? 'Repeats daily' : 'Repeats weekly'}</span>}
            </div>
          )}
        </div>
        {daily &&
          a.absences[day]?.map((id) => (
            <div key={id} className="sp-bar">
              <b>{name(id)} · absent</b>
              <button
                disabled={disabled}
                onClick={async () => {
                  if (
                    await confirmAction(
                      'Clear this absence? Existing cover stays in place until you restore each lesson.',
                    )
                  )
                    commit('clear_absence', { teacher: id, date: day }, 'Absence cleared')
                }}
              >
                Clear absence
              </button>
            </div>
          ))}
        <div className="sp-scroll">
          {board ? (
            dayGrid()
          ) : (
            <table className="sp-week">
              <thead>
                <tr>
                  <th>Period</th>
                  {(daily ? [day] : dates).map((x) => (
                    <th key={x} className={x === a.today && !editing ? 'today' : ''}>
                      {days[weekday(x)]} {!editing && <b>{date(x).getUTCDate()}</b>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {indices.map((i, n) => (
                  <PeriodRow
                    key={i}
                    i={i}
                    at={times[i]}
                    end={ends[i]}
                    previous={ends[indices[n - 1]]}
                    dates={daily ? [day] : dates}
                    period={period}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="sp-bar sp-foot">
          <small>
            {editing
              ? 'Draft · Students and teachers see the published week.'
              : 'Kathmandu time · Sunday to Friday'}
          </small>
          {editing ? (
            <button onClick={() => edit(false)}>View published</button>
          ) : (
            <button onClick={() => show({ type: 'events' })}>
              <Bell /> Notifications
            </button>
          )}
        </div>
        {!slots && !editing && !board && (
          <p>Choose Edit routine to assign subjects and teachers for the week.</p>
        )}
        {dialog && routineDialog()}
      </>
    )
  }
  function routineDialog() {
    const { x, slot, v, type } = dialog,
      title = days[weekday(x || day)] + ' · ' + (times[slot] || '')
    if (type === 'times')
      return (
        <Timings
          {...common}
          initial={times.map((t, i) => [t, ends[i], a.shifts[i]])}
          apply={(periods) => commit('timings', { periods }, 'Class times saved')}
        />
      )
    if (type === 'events')
      return (
        <Panel {...common} title="Institution notifications">
          <Link to="/notifications">
            My notifications <ChevronRight />
          </Link>
          {!a.events.length && <p>No changes published yet.</p>}
          {a.events.map((event) => (
            <div key={event.id} className="sp-event">
              <b>{event.title}</b>
              <p>{event.detail}</p>
              <small>
                {new Date(event.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu' })}
              </small>
            </div>
          ))}
        </Panel>
      )
    if (type === 'publish')
      return (
        <Panel
          {...common}
          title="Publish routine"
          save="Publish & notify"
          onSubmit={() => commit('publish', { week }, 'Routine published', () => edit(false))}
        >
          <p>
            {s.label} · {Object.keys(week).length} periods every week until changed. Dated replacements remain
            in place.
          </p>
          <p>Affected teachers and students will receive in-app notifications.</p>
        </Panel>
      )
    if (type === 'copy')
      return (
        <Panel
          {...common}
          title="Repeat day"
          save="Copy to draft"
          onSubmit={(f) => {
            let source = f.elements.source.value,
              next = { ...week },
              targets = formValues(f, 'to')
            if (!targets.length) return setError('Choose a destination day.')
            for (let d of targets)
              indices.forEach((i) => {
                let k = d + ':' + i,
                  val = week[source + ':' + i]
                if (val) next[k] = val
                else delete next[k]
              })
            draft(next)
          }}
        >
          <label>
            Copy from
            <select name="source">
              {order.map((d) => (
                <option key={d} value={d}>
                  {days[d]}
                </option>
              ))}
            </select>
          </label>
          <h3>Replace {current} periods on</h3>
          {order.map((d) => (
            <label className="sp-check" key={d}>
              <input name="to" type="checkbox" value={d} defaultChecked />
              {days[d]}
            </label>
          ))}
        </Panel>
      )
    const options = s.subjects.filter((c) => c.classroom.status === 'active')
    const subjectField = (
      <label>
        Subject
        <select
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value)
            setTeacher(byId.get(e.target.value)?.lead || '')
          }}
        >
          <option value="">Free period</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
    )
    if (type === 'slot')
      return (
        <Panel
          {...common}
          title={title}
          save="Save to draft"
          onSubmit={(f) => {
            const next = { ...week }
            for (const d of f.elements.repeat.checked ? order : [weekday(x)]) {
              const k = d + ':' + slot
              if (subject) next[k] = { subject, teacher }
              else delete next[k]
            }
            draft(next)
          }}
        >
          {subjectField}
          {subject && (
            <label>
              Teacher for this period
              <Teacher
                teachers={teachers}
                regular={regular(s)}
                value={teacher}
                change={(e) => setTeacher(e.target.value)}
              />
            </label>
          )}
          <label className="sp-check">
            <input type="checkbox" name="repeat" />
            Repeat this period Sunday to Friday
          </label>
        </Panel>
      )
    if (type === 'absence') {
      const affected = sections
        .flatMap((c) => times.map((t, i) => ({ section: c, slot: i, v: entry(c, absDate, i) })))
        .filter((r) => r.v?.teachers.includes(teacher) && upcoming(absDate, times[r.slot]))
      return (
        <Panel
          {...common}
          title="Mark teacher absent"
          save="Save & notify"
          action={!!affected.length}
          onSubmit={(f) => {
            const entries = affected.map((r, i) => ({
              section: r.section.id,
              slot: r.slot,
              subject: r.v.subject,
              teachers: [...r.v.teachers.filter((t) => t !== teacher), f.elements['cover' + i].value].filter(
                Boolean,
              ),
            }))
            commit('exceptions', { absent: teacher, date: absDate, entries }, 'Absence recorded', () => {
              setDay(absDate)
              setDaily(true)
              selectSection(entries[0].section)
            })
          }}
        >
          <label>
            Teacher
            <Teacher teachers={teachers} value={teacher} change={(e) => setTeacher(e.target.value)} />
          </label>
          <label>
            Date
            <input
              type="date"
              min={a.today}
              value={absDate}
              onChange={(e) => {
                if (e.target.value >= a.today) setAbsDate(e.target.value)
              }}
            />
          </label>
          <p>{affected.length} upcoming periods across all sections</p>
          {affected.map((r, i) => (
            <label key={teacher + absDate + r.section.id + i}>
              {times[r.slot]} · {r.section.label} · {byId.get(r.v.subject)?.name}
              <Teacher
                teachers={teachers.filter((t) => !r.v.teachers.includes(t.id))}
                regular={regular(r.section)}
                name={'cover' + i}
                optional
                busy={(id) => busy(id, absDate, r.slot, r.section.id)}
              />
            </label>
          ))}
        </Panel>
      )
    }
    const swaps =
      op === 'Swap periods'
        ? sections.flatMap((section) =>
            times.flatMap((at, i) => {
              if ((section.id === s.id && slot === i) || !upcoming(x, at)) return []
              const other = entry(section, x, i)
              if (!other?.teachers.length || other.cancel) return []
              const match = (group, id) =>
                group.subjects.find(
                  (c) =>
                    c.classroom.status === 'active' &&
                    normalize(c.name) === normalize(byId.get(id)?.name || ''),
                )
              const left = match(s, other.subject),
                right = match(section, v.subject)
              if (!left || !right || (left.id === v.subject && v.teachers.join() === other.teachers.join()))
                return []
              const blocked =
                other.teachers.some((t) => busy(t, x, slot, s.id, i, section.id)) ||
                v.teachers.some((t) => busy(t, x, i, section.id, slot, s.id))
              return [
                {
                  id: section.id + ':' + i,
                  blocked,
                  label: [at, section.label, left.name, other.teachers.map(name).join(', ')].join(' · '),
                  entries: [
                    { section: s.id, slot, subject: left.id, teachers: other.teachers },
                    { section: section.id, slot: i, subject: right.id, teachers: v.teachers },
                  ],
                },
              ]
            }),
          )
        : []
    const actions =
      v && !v.cancel
        ? [
            'Replace teacher',
            'Add teacher',
            ...(v.teachers.length ? ['Remove teacher'] : []),
            ...(v.teachers.length ? ['Swap periods'] : []),
            'Cancel period',
            'Change subject',
          ]
        : ['Add lesson']
    if (v?.changed) actions.push('Restore regular routine')
    const different = ['Add lesson', 'Change subject'].includes(op)
    const requires = ['Replace teacher', 'Add teacher'].includes(op) || different
    return (
      <Panel
        {...common}
        title={title + ' · ' + format(x)}
        save="Save & notify"
        onSubmit={(f) => {
          if (op === 'Swap periods') {
            const choice = swaps.find((item) => item.id === f.elements.swap.value && !item.blocked)
            if (!choice) return setError('Select an available period.')
            return commit('exceptions', { date: x, entries: choice.entries }, 'Periods swapped')
          }
          let ts = [...(v?.teachers || [])],
            index = Number(f.elements.old?.value || 0)
          if (different) ts = [teacher]
          if (op === 'Replace teacher') ts.splice(index, 1, teacher)
          if (op === 'Add teacher') ts.push(teacher)
          if (op === 'Remove teacher') ts.splice(index, 1)
          if (different && !subject) return setError('Select a subject.')
          if (requires && (!teacher || busy(teacher, x, slot, s.id)))
            return setError('Select an available teacher.')
          commit(
            'exceptions',
            {
              date: x,
              entries: [
                {
                  section: s.id,
                  slot,
                  subject: different ? subject : v?.subject,
                  teachers: ts,
                  cancel: op === 'Cancel period',
                  restore: op === 'Restore regular routine',
                },
              ],
            },
            'Lesson updated',
          )
        }}
      >
        <p>
          {s.label} · {byId.get(v?.subject)?.name || 'Free'} · {v?.teachers.map(name).join(', ')}
        </p>
        <label>
          This date only
          <select
            value={op}
            onChange={(e) => {
              setOp(e.target.value)
              setTeacher('')
              setSubject(v?.subject || '')
            }}
          >
            {actions.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        {op === 'Swap periods' && (
          <label>
            Exchange subjects and teachers
            <select name="swap" required defaultValue="">
              <option value="">Choose another upcoming period</option>
              {swaps.map((item) => (
                <option key={item.id} value={item.id} disabled={item.blocked}>
                  {item.label}
                  {item.blocked ? ' — busy' : ''}
                </option>
              ))}
            </select>
            {!swaps.some((item) => !item.blocked) && <small>No compatible periods available today.</small>}
          </label>
        )}
        {different && subjectField}
        {['Replace teacher', 'Remove teacher'].includes(op) && !!v?.teachers.length && (
          <label>
            Current teacher
            <select name="old">
              {v.teachers.map((id, i) => (
                <option key={id} value={i}>
                  {name(id)}
                </option>
              ))}
            </select>
          </label>
        )}
        {requires && (
          <label>
            Teacher
            <Teacher
              teachers={teachers}
              regular={regular(s)}
              value={teacher}
              change={(e) => setTeacher(e.target.value)}
              busy={(id) =>
                !different && v?.teachers.includes(id) ? 'Already assigned' : busy(id, x, slot, s.id)
              }
            />
          </label>
        )}
        <p>Cover applies only to this period. The regular timetable stays in place.</p>
      </Panel>
    )
  }
  return (
    <section ref={area} className="sp" aria-busy={disabled}>
      {mode === 'students' ? roster() : mode === 'allocation' ? matrix() : routine()}
      {!dialog && error && <p role="alert">{error}</p>}
    </section>
  )
}
function PeriodRow({ at, end, previous, i, dates, period }) {
  return (
    <>
      {previous && previous !== at && (
        <tr className="sp-break">
          <td colSpan={dates.length + 1}>
            Break · {previous} – {at}
          </td>
        </tr>
      )}
      <tr>
        <td>
          <b>{at}</b>
          <br />
          <small>{end}</small>
        </td>
        {dates.map((x) => period(x, i))}
      </tr>
    </>
  )
}

function Timings({ initial, apply, ...common }) {
  const [rows, setRows] = useState(initial)
  const [message, warn] = useState('')
  function generate(f, append) {
    const fields = f.elements
    const next = buildPeriods(
      fields.startAt.value,
      +fields.count.value,
      +fields.duration.value,
      +fields.gap.value,
      fields.shiftName.value,
    )
    if (!next.length || (append && next.length + rows.length > 32))
      return warn(
        'Check the shift name, number of periods and times. Finish before midnight, with up to 32 periods total.',
      )
    setRows(append ? [...rows, ...next] : next)
    warn('')
  }
  function update(i, j, value) {
    setRows(rows.map((row, n) => (n === i ? row.map((v, k) => (k === j ? value : v)) : row)))
  }
  return (
    <Panel {...common} title="Class timings" save="Apply to institution" onSubmit={() => apply(rows)}>
      <p>Applies to every section in Kathmandu time. Lessons and dated changes keep their period numbers.</p>
      <details>
        <summary>Build a shift</summary>
        <div className="sp-builder">
          <label>
            Shift
            <input name="shiftName" maxLength={32} defaultValue="Morning" />
          </label>
          <label>
            Starts
            <input type="time" name="startAt" defaultValue="06:30" />
          </label>
          <label>
            Periods
            <input type="number" name="count" defaultValue="5" />
          </label>
          <label>
            Minutes each
            <input type="number" name="duration" defaultValue="40" />
          </label>
          <label>
            Break (min)
            <input type="number" name="gap" defaultValue="0" />
          </label>
        </div>
        <div className="sp-row">
          <button type="button" className="sp-border" onClick={(e) => generate(e.target.form, false)}>
            Replace preview
          </button>
          <button type="button" className="sp-border" onClick={(e) => generate(e.target.form, true)}>
            Append shift
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
      </details>
      <p>Adjust individual times below. Leave a gap for a break.</p>
      <div className="sp-hours">
        <b>#</b>
        <b>Shift</b>
        <b>Start</b>
        <b>End</b>
      </div>
      {rows.map((row, i) => (
        <div className="sp-hours" key={i}>
          <span>{i + 1}</span>
          {[2, 0, 1].map((j) => (
            <input
              key={j}
              type={j === 2 ? 'text' : 'time'}
              required
              maxLength={32}
              aria-label={['Start', 'End', 'Shift'][j] + ' ' + (i + 1)}
              value={row[j]}
              onChange={(e) => update(i, j, e.target.value)}
            />
          ))}
        </div>
      ))}
      <div className="sp-row">
        <button
          type="button"
          disabled={rows.length >= 32}
          onClick={() => setRows([...rows, [rows.at(-1)[1], '', rows.at(-1)[2]]])}
        >
          + Period
        </button>
        <button type="button" disabled={rows.length === 1} onClick={() => setRows(rows.slice(0, -1))}>
          Remove last
        </button>
      </div>
    </Panel>
  )
}
