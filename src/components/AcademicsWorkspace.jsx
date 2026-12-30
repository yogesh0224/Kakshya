import { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react'
import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut } from 'd3-ease'
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Plus,
  Ellipsis,
  Search,
  Check,
  Trash2,
  Copy,
  Pencil,
  X,
  BookOpenText,
  Atom,
  FlaskConical,
  Calculator,
  Languages,
  CodeXml,
  Leaf,
  Hash,
  Library,
  Link2,
} from 'lucide-react'
import { academicDirectory, weeklyPeriods } from '../lib/academicDirectory'
import { changeAcademics } from '../lib/institutionApi'
import { loadWeeklyRoutines, nepalDate } from '../lib/classroomAccessApi'
import '../styles/AcademicsWorkspace.css'
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const photos = ['#e6edf9', '#f2eae0', '#dff1ec', '#ebe8f7', '#f6e7ec']
const topics = [
  'English',
  'Nepali',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Computer Science',
  'Biology',
  'Science',
  'Social Studies',
]
const icons = [
  BookOpenText,
  Languages,
  Calculator,
  Atom,
  FlaskConical,
  CodeXml,
  Leaf,
  FlaskConical,
  BookOpen,
]
const animate = () =>
  document.documentElement.dataset.reducedMotion !== 'true' &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches
function enter(node, y = 5) {
  if (!node || !animate()) return
  let d = select(node)
    .interrupt()
    .style('opacity', 0)
    .style('transform', 'translateY(' + y + 'px)')
  d.transition()
    .ease(easeCubicOut)
    .duration(200)
    .style('transform', 'translateY(0px)')
    .style('opacity', 1)
  return () => d.interrupt().style('opacity', null).style('transform', null)
}
function Tabs({ items, active, change, label }) {
  let root = useRef()
  useLayoutEffect(() => {
    let target = root.current.querySelector('[aria-current]'),
      line = select(root.current.lastElementChild)
    function update(smooth) {
      line.interrupt()
      ;(smooth && animate() ? line.transition().duration(225).ease(easeCubicOut) : line)
        .style('width', target.offsetWidth + 'px')
        .style('transform', 'translateX(' + target.offsetLeft + 'px)')
    }
    update(true)
    let w = () => update(false)
    window.addEventListener('resize', w)
    if (document.fonts.status === 'loading')
      document.fonts.ready.then(() => {
        if (target.matches('[aria-current]')) update(false)
      })
    return () => window.removeEventListener('resize', w)
  }, [active, items.map((i) => i[2]).join()])
  return (
    <nav className="tabs" aria-label={label} ref={root}>
      {items.map(([name, Icon, n]) => (
        <button
          key={name}
          aria-current={name === active ? 'page' : undefined}
          onClick={() => change(name)}
        >
          {Icon && <Icon />}
          {name}
          {n != null && <small>{n}</small>}
        </button>
      ))}
      <i />
    </nav>
  )
}
function Icon({ name }) {
  const I = icons[topics.indexOf(name)] || BookOpen
  return <I />
}
function Avatar({ name }) {
  return (
    <b className="face" style={{ background: photos[name.charCodeAt(0) % 5] }}>
      {name
        .split(' ')
        .map((p) => p[0])
        .slice(0, 2)
        .join('')}
    </b>
  )
}
function Field({ name, value, rename }) {
  let [edit, set] = useState(false),
    el = useRef()
  useLayoutEffect(() => {
    if (edit) el.current.select()
  }, [edit])
  if (!edit)
    return (
      <button
        title={'Rename ' + value}
        aria-label={'Rename ' + value}
        className="inline"
        onClick={() => set(true)}
      >
        {value}
      </button>
    )
  return (
    <input
      aria-label={name}
      maxLength={70}
      ref={el}
      defaultValue={value}
      onBlur={(e) => {
        let v = e.target.value.trim()
        if (v !== value) rename(v)
        set(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.target.value = value
          e.target.blur()
        }
        if (e.key === 'Enter') e.target.blur()
      }}
    />
  )
}
function Modal({ title, close, children }) {
  let el = useRef()
  useLayoutEffect(() => {
    let d = el.current,
      old = document.activeElement
    d.showModal()
    d.querySelector('input:not([type=checkbox]),select')?.focus()
    enter(d, 8)
    return () => {
      d.close()
      old?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={el}
      onCancel={close}
      onClick={(e) => {
        if (e.target === el.current) close()
      }}
      aria-labelledby="modalTitle"
    >
      <div>
        <div className="row">
          <h3 id="modalTitle">{title}</h3>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Routine({ org, subjects, openTimetable }) {
  const [day, setDay] = useState((new Date(nepalDate() + 'T00:00:00Z').getUTCDay() + 6) % 7)
  const [result, set] = useState(null)
  useEffect(() => {
    let active = true
    loadWeeklyRoutines(org)
      .then((r) => {
        if (active) set(r)
      })
      .catch(() => {
        if (active) set({ ok: false })
      })
    return () => {
      active = false
    }
  }, [org])
  if (!result) return <p role="status">Loading timetable…</p>
  if (!result.ok) return <p role="alert">Could not load the timetable.</p>
  const rows = weeklyPeriods(subjects, result.data.routines, day, nepalDate())
  return (
    <>
      <div className="days">
        {days.map((d, i) => (
          <button key={d} aria-label={d} aria-current={i === day || undefined} onClick={() => setDay(i)}>
            {d.slice(0, 3)}
          </button>
        ))}
      </div>
      <h4>Weekly timetable · Nepal time</h4>
      {rows.map((p, i) => (
        <button key={i} className="record" onClick={() => openTimetable(p.classId)}>
          <time>
            {p.start_time}–{p.end_time}
          </time>
          {p.name}
          <small>{[p.teacher_name, p.room].filter(Boolean).join(' · ')}</small>
          <ChevronRight />
        </button>
      ))}
      {!rows.length && <p>No regular periods on {days[day]}</p>}
    </>
  )
}

export default function AcademicsWorkspace(props) {
  if (!props.overview?.academics)
    return <p role="status">Academics unavailable. Refresh institution records.</p>
  return <Workspace {...props} />
}
function Workspace({ sectionKey, planner, overview, disabled, run, openTimetable, openAssign, directory: openDirectory }) {
  const { grades, available } = useMemo(() => academicDirectory(overview), [overview])
  const sections = grades.flatMap((x) => x.sections)
  const [target, to] = useState(sectionKey || null),
    [tab, setTab] = useState('Subjects'),
    [query, search] = useState(''),
    [selection, choose] = useState([]),
    [modal, M] = useState(null),
    [toast, T] = useState(null),
    [adding, add] = useState(false),
    [tree, open] = useState(false),
    [error, fail] = useState('')
  const g = grades.find((x) => x.id === target || x.sections.some((y) => y.id === target)) || grades[0]
  const s = g?.id === target ? null : g?.sections.find((x) => x.id === target) || g?.sections[0],
    id = s?.id || g?.id
  const [expanded, expand] = useState([g?.id]),
    page = useRef(),
    notice = useRef(),
    newRow = useRef()
  const staff = s?.teachers || [],
    maySchedule = ['owner', 'coordinator'].includes(overview.role)
  const current = overview.academics.revision
  useLayoutEffect(() => enter(page.current), [id, tab])
  useLayoutEffect(() => {
    if (!toast) return
    enter(notice.current)
    let t = setTimeout(() => T(null), 6500)
    return () => clearTimeout(t)
  }, [toast])
  useLayoutEffect(() => {
    if (adding) {
      newRow.current?.focus()
      newRow.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [adding])
  useEffect(() => {
    clean()
    M(null)
  }, [current])
  function clean() {
    search('')
    choose([])
    add(false)
    open(false)
    fail('')
  }
  function visit(target, parent) {
    clean()
    to(target)
    expand((old) => [...new Set([...old, parent])])
    setTab('Subjects')
  }
  function prompt(kind, item) {
    open(false)
    fail('')
    M({ kind, item })
  }
  function save(action, body, message, undo) {
    if (disabled) return
    fail('')
    const revision = current
    return run(
      async () => {
        const result = await changeAcademics(overview.id, { action, revision, section: s?.id, ...body })
        if (!result.ok) fail(result.error)
        return result
      },
      '',
      (receipt) => {
        clean()
        M(null)
        T({ message, undo, revision: receipt.revision })
        if (receipt.id) visit(receipt.id, body.grade || receipt.id)
        if (action === 'delete_grade') to(null)
      },
    )
  }
  function submit(e) {
    e.preventDefault()
    const form = new FormData(e.target),
      name = form.get('name')?.trim(),
      room = form.get('room')?.trim()
    const links = s?.subjects
      .filter((x) => selection.includes(x.id))
      .map(({ id, name, elective }) => ({ id, name, elective }))
    switch (kind) {
      case 'Add grade':
        return save('add_grade', { name }, 'Grade added')
      case 'Edit grade':
        return save('edit_grade', { grade: g.id, name }, 'Grade renamed', {
          action: 'edit_grade',
          grade: g.id,
          name: g.name,
        })
      case 'Delete grade':
        return save('delete_grade', { grade: g.id }, 'Grade deleted')
      case 'Add section':
        return save(
          'add_section',
          { grade: item.id, name, room, source: form.get('source') },
          'Section added',
        )
      case 'Edit section':
        return save('edit_section', { name, room }, 'Section updated', {
          action: 'edit_section',
          section: id,
          name: s.name,
          room: s.room,
        })
      case 'Delete section':
        return save('delete_section', {}, 'Section deleted')
      case 'Copy subjects':
        return save('copy', { class_ids: selection, targets: form.getAll('dest') }, 'Subjects copied')
      case 'Unlink subjects':
        return save('unlink', { class_ids: selection }, 'Subjects unlinked', {
          action: 'link',
          section: id,
          class_ids: selection,
          links,
        })
      case 'Link class':
        return save(
          'link',
          { class_ids: [form.get('class')], links: [{ id: form.get('class'), name }] },
          'Class linked',
        )
      case 'Add student':
        return save(
          'enroll',
          { member: form.get('student'), class_ids: form.getAll('subjects') },
          'Student enrolled',
        )
      case 'Manage timetable':
        M(null)
        return openTimetable(form.get('class'))
    }
  }
  function directory() {
    return (
      <div className="directory">
        <div className="row">
          <h4>Grades</h4>
          <small>{grades.length}</small>
        </div>
        {grades.map((x) => (
          <div className="group" key={x.id}>
            <div className="grade">
              <button
                aria-label={'Toggle ' + x.name}
                aria-expanded={expanded.includes(x.id)}
                onClick={() =>
                  expand(
                    expanded.includes(x.id) ? expanded.filter((y) => y !== x.id) : [...expanded, x.id],
                  )
                }
              >
                <ChevronRight />
              </button>
              <button
                className="grow"
                aria-current={x.id === id || undefined}
                onClick={() => visit(x.id, x.id)}
              >
                {x.name}
              </button>
              <button
                aria-label={'Add section to ' + x.name}
                title="Add section"
                onClick={() => prompt('Add section', x)}
              >
                <Plus />
              </button>
            </div>
            <div
              className="branch"
              data-open={expanded.includes(x.id)}
              inert={!expanded.includes(x.id) ? '' : undefined}
            >
              <div>
                {x.sections.map((a) => (
                  <button
                    key={a.id}
                    aria-current={id === a.id || undefined}
                    onClick={() => visit(a.id, x.id)}
                  >
                    <Hash />
                    {a.name}
                  </button>
                ))}
                {!x.sections.length && (
                  <button onClick={() => prompt('Add section', x)}>
                    <Plus />
                    Add section
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        <button className="soft" onClick={() => prompt('Add grade')}>
          <Plus />
          Add grade
        </button>
      </div>
    )
  }
  function listing(x) {
    return (
      <button
        className="record"
        key={x.id}
        onClick={() => visit(x.id, grades.find((y) => y.sections.includes(x)).id)}
      >
        <Hash />
        {x.name}
        <small>
          {x.subjects.length} subjects · {x.students.length} students
        </small>
        <ChevronRight />
      </button>
    )
  }
  function results() {
    if (!g)
      return (
        <div className="empty">
          <h2>Academics</h2>
          <p>No grades yet</p>
          <button className="primary" onClick={() => prompt('Add grade')}>
            <Plus />
            Add grade
          </button>
        </div>
      )
    if (!s)
      return (
        <>
          <div className="row">
            <h2>{g.name}</h2>
            <button className="border" onClick={() => prompt('Edit grade', g)}>
              <Pencil />
              Edit grade
            </button>
          </div>
          <h4>Sections</h4>
          {g.sections.map(listing)}
          <button className="soft" onClick={() => prompt('Add section', g)}>
            <Plus />
            Add section
          </button>
        </>
      )
    const list = s.subjects.filter((x) =>
        (x.name + ' ' + x.teacher).toLowerCase().includes(query.toLowerCase()),
      ),
      all = list.length > 0 && list.every((x) => selection.includes(x.id))
    return (
      <>
        <div className="row heading">
          <div className="crumb">
            <button onClick={() => visit(g.id, g.id)}>{g.name}</button>
            <ChevronRight />
            <h2>{s.name}</h2>
            <button
              title="Edit section"
              aria-label="Edit section"
              onClick={() => prompt('Edit section', s)}
            >
              <Ellipsis />
            </button>
          </div>
          {tab === 'Subjects' && (
            <button
              className="primary"
              onClick={() => {
                search('')
                choose([])
                add(true)
                newRow.current?.focus()
              }}
            >
              <Plus />
              Add subject
            </button>
          )}
          {tab === 'Students' && (
            <button className="primary" onClick={() => planner('students',id)}>
              <Plus />
              Manage roster
            </button>
          )}
          {tab === 'Teachers' && maySchedule && <button className="primary" onClick={() => planner('allocation',id)}>Teaching allocation</button>}
          {tab === 'Routine' && maySchedule && (
            <button
              className="primary"
              onClick={() => planner('routine',id)}
            >
              Section routine
            </button>
          )}
        </div>
        <Tabs
          label="Section"
          items={[
            ['Subjects', null, s.subjects.length],
            ['Students', null, s.students.length],
            ['Teachers', null, staff.length],
            ['Routine'],
          ]}
          active={tab}
          change={(n) => {
            clean()
            setTab(n)
          }}
        />
        {tab === 'Subjects' ? (
          <>
            <div className="row tools">
              {selection.length ? (
                <>
                  <b>{selection.length} selected</b>
                  <button disabled={sections.length < 2} onClick={() => prompt('Copy subjects')}>
                    <Copy />
                    Copy to…
                  </button>
                  <button className="danger" onClick={() => prompt('Unlink subjects')}>
                    <Trash2 />
                    Unlink
                  </button>
                  <button aria-label="Clear selection" onClick={() => choose([])}>
                    <X />
                  </button>
                </>
              ) : (
                <>
                  <label>
                    <Search />
                    <input
                      type="search"
                      aria-label="Find a subject or teacher"
                      placeholder="Find a subject or teacher"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  <span>{s.room}</span>
                </>
              )}
            </div>
            <div className="matrix">
              <div className="line head">
                <input
                  type="checkbox"
                  aria-label="Select all subjects"
                  checked={all}
                  onChange={() => choose(all ? [] : list.map((x) => x.id))}
                />
                <span>Subject</span>
                <span>Teacher</span>
                <span>Type</span>
              </div>
              {list.map((x) => (
                <div key={x.id} className="line" data-active={selection.includes(x.id)}>
                  <input
                    aria-label={'Select ' + x.name}
                    type="checkbox"
                    checked={selection.includes(x.id)}
                    onChange={() =>
                      choose(
                        selection.includes(x.id)
                          ? selection.filter((y) => y !== x.id)
                          : [...selection, x.id],
                      )
                    }
                  />
                  <div className="title">
                    <Icon name={x.name} />
                    <Field
                      name="Subject name"
                      value={x.name}
                      rename={(v) =>
                        save('rename_subject', { class_ids: [x.id], name: v }, 'Subject renamed', {
                          action: 'rename_subject',
                          class_ids: [x.id],
                          section: id,
                          name: x.name,
                        })
                      }
                    />
                  </div>
                  <button
                    className="pick"
                    onClick={() =>
                      x.classroom.status !== 'active' || x.teacher
                        ? openDirectory(x.id)
                        : openAssign(x.id)
                    }
                    title={x.teacher || 'Assign teacher'}
                  >
                    {x.teacher && <Avatar name={x.classroom.teachers[0].name} />}
                    <span>
                      {x.classroom.status !== 'active'
                        ? x.classroom.status
                        : x.teacher || 'Assign teacher'}
                    </span>
                    <ChevronRight />
                  </button>
                  <label className="pick">
                    <select
                      disabled={x.classroom.status !== 'active'}
                      value={x.elective ? 'Elective' : 'Core'}
                      aria-label={'Type for ' + x.name}
                      onChange={() =>
                        save(
                          'set_type',
                          { class_ids: [x.id], elective: !x.elective },
                          'Subject type updated',
                          { action: 'set_type', class_ids: [x.id], section: id, elective: x.elective },
                        )
                      }
                    >
                      <option>Core</option>
                      <option>Elective</option>
                    </select>
                    <ChevronDown />
                  </label>
                </div>
              ))}
            </div>
            {!list.length && <p>{query ? 'No matching subjects' : 'No subjects yet'}</p>}
            {adding ? (
              <form
                className="newrow"
                onSubmit={(e) => {
                  e.preventDefault()
                  save('add_subject', { name: newRow.current.value }, 'Subject added')
                }}
              >
                <Plus />
                <input
                  required
                  maxLength={70}
                  ref={newRow}
                  placeholder="Subject name"
                  aria-label="New subject"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') add(false)
                  }}
                />
                <button className="primary">Add</button>
                <button type="button" onClick={() => add(false)}>
                  Cancel
                </button>
              </form>
            ) : null}
            {!!available.length && (
              <button className="soft" onClick={() => prompt('Link class')}>
                <Link2 />
                Link existing class
              </button>
            )}
          </>
        ) : tab === 'Routine' ? (
          maySchedule ? (
            <>
              <button className="record" onClick={() => planner('routine',id)}>Weekly routine · {Object.keys(overview.academics.plans?.[id]?.week || {}).length} periods <ChevronRight /></button>
              <h4>Room timetables</h4>
              <Routine org={overview.id} subjects={active} openTimetable={openTimetable} />
            </>
          ) : (
            <p>Timetable management is available to owners and coordinators.</p>
          )
        ) : (
          <>
            {!(tab === 'Students' ? s.students : staff).length && <p>No {tab.toLowerCase()} assigned</p>}
            {(tab === 'Students' ? s.students : staff).map((person) => (
              <button
                className="record"
                key={person.id}
                onClick={() => prompt('Class assignments', person)}
              >
                <Avatar name={person.name} />
                {person.name}
                <small>
                  {s.subjects
                    .filter((x) => x.classroom[tab.toLowerCase()].some((p) => p.id === person.id))
                    .map((x) => x.name)
                    .join(', ')}
                </small>
                <ChevronRight />
              </button>
            ))}
          </>
        )}
      </>
    )
  }
  const kind = modal?.kind,
    item = modal?.item,
    destructive = kind?.startsWith('Delete') || kind === 'Unlink subjects'
  const active = s?.subjects.filter((x) => x.classroom.status === 'active') || []
  const students = overview.members.filter(
    (m) => m.assignment_eligibility?.allowed && m.assignment_eligibility.role === 'student',
  )
  return (
    <div className="kk-academics" aria-busy={disabled}>
      <div className="sheet">
        <div className="desktopTree">{directory()}</div>
        <div className="mobile">
          <button className="chooser" onClick={() => open(true)}>
            <Library />
            Grades and sections
            <ChevronDown />
          </button>
        </div>
        <section ref={page}>{results()}</section>
      </div>
      <button className="soft" onClick={() => openDirectory()}>
        All classes
        <ChevronRight />
      </button>
      {tree && (
        <Modal title="Grades and sections" close={() => open(false)}>
          {directory()}
        </Modal>
      )}
      {modal && (
        <Modal title={kind} close={() => M(null)}>
          {kind === 'Class assignments' ? (
            <>
              <p>{item.name}</p>
              {s.subjects
                .filter((x) => x.classroom[tab.toLowerCase()].some((p) => p.id === item.id))
                .map((x) => (
                  <button className="record" key={x.id} onClick={() => openDirectory(x.id)}>
                    {x.name}
                    <ChevronRight />
                  </button>
                ))}
            </>
          ) : (
            <form onSubmit={submit} key={kind}>
              {destructive ? (
                <p>
                  {kind === 'Unlink subjects'
                    ? 'Unlink selected subjects? Classes, rosters and lessons will remain in All classes.'
                    : 'Delete ' + item.name + '?'}
                </p>
              ) : kind === 'Copy subjects' ? (
                <>
                  <p>Copy names and types only. Existing subjects stay unchanged.</p>
                  <div className="targets">
                    {grades.map((x) => (
                      <div key={x.id}>
                        <h4>{x.name}</h4>
                        {x.sections
                          .filter((a) => a.id !== id)
                          .map((a) => (
                            <label key={a.id}>
                              <input type="checkbox" name="dest" value={a.id} />
                              {a.name}
                            </label>
                          ))}
                      </div>
                    ))}
                  </div>
                </>
              ) : kind === 'Add student' ? (
                <>
                  {students.length ? (
                    <>
                      <label>
                        Student
                        <select name="student" required defaultValue="">
                          <option disabled value="">
                            Select student
                          </option>
                          {students.map((m) => (
                            <option value={m.membership_id} key={m.id}>
                              {m.name} · {m.username}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="targets">
                        <h4>Subject access</h4>
                        {active.map((x) => (
                          <label key={x.id}>
                            <input
                              type="checkbox"
                              defaultChecked={!x.elective}
                              name="subjects"
                              value={x.id}
                            />
                            {x.name}
                          </label>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p>Add a student in People first.</p>
                  )}
                </>
              ) : kind === 'Manage timetable' ? (
                <label>
                  Subject
                  <select name="class">
                    {active.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : kind === 'Link class' ? (
                <>
                  <label>
                    Class
                    <select
                      required
                      defaultValue=""
                      name="class"
                      onChange={(e) => {
                        const c = available.find((a) => a.id === e.target.value)
                        e.target.form.elements.namedItem('name').value = (c.subject || c.name).slice(
                          0,
                          70,
                        )
                      }}
                    >
                      <option disabled value="">
                        Choose a class
                      </option>
                      {available.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} · {c.subject}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Subject name
                    <input name="name" required maxLength={70} />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    {kind.endsWith('grade') ? 'Grade' : 'Section'} name
                    <input
                      name="name"
                      required
                      maxLength={50}
                      defaultValue={kind.startsWith('Edit') ? item.name : ''}
                    />
                  </label>
                  {kind.endsWith('section') && (
                    <label>
                      Room
                      <input name="room" maxLength={60} defaultValue={item.room} />
                    </label>
                  )}
                  {kind === 'Add section' && (
                    <label>
                      Copy subjects from
                      <select name="source">
                        <option value="">Start empty</option>
                        {grades.map((x) => (
                          <optgroup label={x.name} key={x.id}>
                            {x.sections.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}
              {error && <small role="alert">{error}</small>}
              <footer>
                {kind.startsWith('Edit') && (
                  <button
                    type="button"
                    className="danger"
                    onClick={() => prompt(kind.replace('Edit', 'Delete'), item)}
                  >
                    Delete
                  </button>
                )}
                <button type="button" className="push" onClick={() => M(null)}>
                  Cancel
                </button>
                <button
                  disabled={disabled || (kind === 'Add student' && !students.length)}
                  className={destructive ? 'red' : 'primary'}
                >
                  {destructive
                    ? kind.split(' ')[0]
                    : kind.startsWith('Edit')
                      ? 'Save changes'
                      : kind === 'Manage timetable'
                        ? 'Open timetable'
                        : kind}
                </button>
              </footer>
            </form>
          )}
        </Modal>
      )}
      {toast && (
        <div className="toast" ref={notice} role="status">
          <Check />
          {toast.message}
          {toast.undo && toast.revision === current && (
            <button
              disabled={disabled}
              onClick={() => save(toast.undo.action, toast.undo, 'Change undone')}
            >
              Undo
            </button>
          )}
          <button aria-label="Dismiss" onClick={() => T(null)}>
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
