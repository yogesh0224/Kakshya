import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMemoryRouter, matchRoutes } from 'react-router-dom'
import { shouldBlockInstitutionHistory } from '../src/lib/institutionHistoryGuard.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution has a user-facing Classrooms destination and contextual setup from Classes', () => {
  const institution = read('src/pages/InstitutionPage.jsx')
  assert.match(institution, /id: 'classroom', text: 'Classrooms'/)
  assert.match(institution, /Prepare classroom/)
  assert.match(institution, /showTab\('classroom'\); setOpenClassroomSetup\(true\)/)
  assert.match(institution, /initialOpenSetup=\{openClassroomSetup\}/)
  assert.match(read('src/components/InstitutionClassroomAccess.jsx'), /useState\(Boolean\(initialOpenSetup\)\)/)
  assert.match(institution, /initialClassId=\{selectedClassId\}/)
})

test('one coordinator navigation separates Today, Schedule, Rooms, and Teacher access', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /aria-label="Classroom workspace navigation"/)
  assert.match(ui, /title: 'Today'/)
  assert.match(ui, /title: 'Schedule'/)
  assert.match(ui, /title: 'Rooms & boards'/)
  assert.match(ui, /title: 'Teacher access'/)
  assert.match(ui, /coordinatorMode === 'today' && <section/)
  assert.match(ui, /setupSection === 'rooms' && <section/)
  assert.match(ui, /setupSection === 'schedule' && <TimetableWorkspace/)
  assert.match(ui, /setupSection === 'teachers' && <section/)
  assert.doesNotMatch(ui, /aria-label="Classroom setup sections"/)
  assert.doesNotMatch(ui, /Back to today/)
  assert.match(ui, /workspaceNavRef\.current\?\.scrollIntoView/)
  assert.match(ui, /scroll-mt-28/)
})

test('Today prioritizes institution-wide bulk launch and contextual readiness', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Prepare all manual openings/)
  assert.match(ui, /onClick=\{launchAllToday\}/)
  assert.match(ui, /aria-label="Launch all institution classes today"/)
  assert.match(ui, /aria-label="Classroom setup checklist"/)
  assert.match(ui, /Prepare \{selected\.name\}/)
  assert.match(ui, /aria-expanded=\{classToolsOpen\}/)
  assert.match(ui, /nextSetupStep\.name/)
  assert.match(ui, /All setup steps/)
  assert.match(ui, /No boards need preparation right now/)
  assert.match(ui, /Manage one class/)
  assert.match(ui, /classToolsOpen && selected && <section/)
  assert.match(ui, /nextSetupStep\.action/)
  assert.match(ui, /setupSteps\.map/)
  assert.match(ui, /Add a lesson/)
  assert.match(ui, /dayPlan\.ready\.length === 0 && dayPlan\.skipped\.length === 0/)
  assert.match(ui, /View weekly timetable/)
  assert.match(ui, /setDate\(nepalDate\(\)\)/)
  assert.match(ui, /Retry status/)
  assert.match(ui, /of 3 ready/)
  assert.ok(ui.indexOf('Launch all institution classes today') <
    ui.indexOf('Classroom setup checklist'))
  assert.equal((ui.match(/onClick=\{launchAllToday\}/g) || []).length, 1)
})

test('one timetable owns recurring lessons and one-time classes without board launch controls', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  const start = ui.indexOf("setupSection === 'schedule' && <TimetableWorkspace")
  const end = ui.indexOf("setupSection === 'teachers' && <section")
  assert.ok(start > -1 && end > start)
  const schedule = ui.slice(start, end)
  assert.match(schedule, /<TimetableWorkspace/)
  assert.match(workspace, /createClassShift/)
  assert.match(workspace, /updateClassShift/)
  assert.match(workspace, /cancelClassShift/)
  assert.doesNotMatch(schedule, /launchClass\(/)
  assert.doesNotMatch(workspace, /startBoardTeacher|approveShiftChallenge/)
})
test('class-to-room changes require explicit edit and save', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /aria-label=\{'Edit room: ' \+ roomLabel\(room\.name\)\}/)
  assert.match(ui, /Classes allowed in this room/)
  assert.match(ui, /setEditingClassIds\(\(room\.classes \|\| \[\]\)\.map/)
  assert.doesNotMatch(ui, /Assign \{selected\.name\}/)
  assert.match(ui, /onSubmit=\{\(event\) => saveRoomClasses\(event, editingRoom\)\}/)
  assert.match(ui, /Save room changes/)
})

test('room pairing is not misrepresented as online connectivity', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /Paired · connection unknown/)
  assert.match(ui, /Paired · Online/)
  assert.match(ui, /Paired · Offline/)
  assert.match(ui, /Needs pairing/)
  assert.doesNotMatch(ui, /\? 'Board connected' : 'Board not connected'/)
  assert.doesNotMatch(ui, /Legacy class login/)
  assert.match(ui, /Edit room/)
  assert.match(ui, /Remove room/)
})

test('legacy hashes to schedule, room and teacher controls continue to work', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /window\.location\.hash\.slice\(1\)/)
  assert.match(ui, /'board-section-title', 'shift-section-title', 'teacher-pins-section'/)
  assert.match(ui, /function openSetup\(section/)
  assert.match(ui, /document\.getElementById\(setupFocus\)\?\.scrollIntoView/)
})

// These tests exercise the installed router, not merely JSX source assertions.
// Keep the same checks through the v6 -> v7 dependency migration.
test('installed router resolves actual Kakshya deep-link paths before the catch-all', () => {
  const app = read('src/App.jsx')
  const paths = [...app.matchAll(/<Route path="([^"]+)"/g)].map(match => ({ path: match[1] }))
  const cases = [
    ['/classroom/pair?token=synthetic', '/classroom/pair'],
    ['/classroom/activate?token=synthetic', '/classroom/activate'],
    ['/classes/new', '/classes/new'],
    ['/classes/sample/live/summary', '/classes/:classId/live/summary'],
    ['/classes/sample/memory/lesson', '/classes/:classId/memory/:sessionId'],
    ['/institution-workspace/sample', '/institution-workspace/:orgId'],
    ['/institutions/sample/memories/lesson/read', '/institutions/:orgId/memories/:memoryId/read'],
    ['/student/classes/sample/notebook', '/student/classes/:classId/notebook'],
    ['/unknown-migration-probe', '*'],
  ]
  for (const [url, expected] of cases) {
    assert.equal(matchRoutes(paths, url)?.at(-1)?.route.path, expected, url)
  }
})

test('installed data router blocks dirty institution history and can cancel or proceed', async () => {
  const previous = '/institutions?tab=classes'
  const current = '/institutions?tab=classroom'
  const router = createMemoryRouter([{ path: '*' }], {
    initialEntries: [previous, current], initialIndex: 1,
  })
  try {
    const guard = transition => shouldBlockInstitutionHistory(transition, true)
    router.getBlocker('institution-migration', guard)
    await router.navigate(-1)
    let blocker = router.state.blockers.get('institution-migration')
    assert.equal(blocker?.state, 'blocked')
    assert.equal(router.state.location.search, '?tab=classroom')
    blocker.reset()
    assert.equal(router.state.blockers.get('institution-migration')?.state, 'unblocked')
    assert.equal(router.state.location.search, '?tab=classroom')

    await router.navigate(-1)
    blocker = router.state.blockers.get('institution-migration')
    assert.equal(blocker?.state, 'blocked')
    const committed = new Promise(resolve => {
      const unsubscribe = router.subscribe(state => {
        if (state.location.search === '?tab=classes') {
          unsubscribe()
          resolve()
        }
      })
    })
    blocker.proceed()
    await committed
    assert.equal(router.state.location.search, '?tab=classes')
  } finally {
    router.dispose()
  }
})

test('installed data router allows clean history and preserves query and hash on absolute navigation', async () => {
  const router = createMemoryRouter([{ path: '*' }], {
    initialEntries: ['/institutions?tab=classes', '/institutions?tab=classroom'],
    initialIndex: 1,
  })
  try {
    router.getBlocker('clean-migration', transition => shouldBlockInstitutionHistory(transition, false))
    await router.navigate(-1)
    assert.equal(router.state.location.search, '?tab=classes')
    await router.navigate('/classroom/pair?token=synthetic#approval', { replace: true })
    assert.equal(router.state.location.pathname, '/classroom/pair')
    assert.equal(router.state.location.search, '?token=synthetic')
    assert.equal(router.state.location.hash, '#approval')
    assert.notEqual(router.state.blockers.get('clean-migration')?.state, 'blocked')
  } finally {
    router.dispose()
  }
})

import { classroomDestination, classroomSection } from '../src/lib/institutionSection.js'

test('classroom links retain institution and target class across reload without carrying editor state', () => {
  for (const section of ['today', 'rooms', 'teachers', 'schedule']) {
    const old = new URLSearchParams('org=college&tab=classroom&ttClass=old&ttView=date&ttDate=2026-12-23')
    const url = new URLSearchParams(classroomDestination(old, section, 'M11').toString())
    assert.equal(classroomSection(url), section)
    assert.equal(url.get('org'), 'college')
    assert.equal(url.get('ttClass'), 'M11')
    assert.equal(url.get('ttView'), null)
    assert.equal(url.get('ttDate'), null)
    assert.equal(old.get('ttClass'), 'old')
  }
})

test('legacy editors open Schedule and unknown destinations fall back to Today', () => {
  for (const view of ['weekly', 'date']) {
    assert.equal(classroomSection(new URLSearchParams('section=rooms&ttView=' + view)), 'schedule')
  }
  assert.equal(classroomSection(new URLSearchParams()), 'today')
  assert.equal(classroomSection(new URLSearchParams('section=unknown')), 'today')
})

test('a paired classroom on a quiet day has a timetable link without another setup prompt', () => {
  const ui = read('src/components/InstitutionClassroomAccess.jsx')
  assert.match(ui, /firstRoomStep.next !== 'schedule' && dayVerified/)
  assert.doesNotMatch(ui, /Continue setup/)
  assert.match(ui, /View weekly timetable/)
  assert.match(ui, /activeRooms.length > 1 \|\| roomSearch \|\| roomFilter !== 'all'/)
})
