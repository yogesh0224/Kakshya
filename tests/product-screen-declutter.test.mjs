import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const source = (file) => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')

test('home dashboard omits empty material preview but retains full materials route', () => {
  const home = source('pages/WorkspaceHome.jsx')
  const app = source('App.jsx')
  assert.match(home, /const materials = collectMaterials\(learning\)/)
  assert.match(home, /function MaterialsPanel\(\{ materials \}\)/)
  assert.match(home, /getStudentVisibleResources\(classItem\.id\)/)
  assert.match(home, /const hasSidePanel = secondaryItems\.length > 0 \|\| materials\.length > 0/)
  assert.match(home, /\{materials\.length > 0 && <MaterialsPanel materials=\{materials\} \/>\}/)
  assert.equal(home.match(/<MaterialsPanel\b/g)?.length, 1)
  assert.match(home, /to="\/materials"/)
  assert.match(app, /path="\/materials"/)
  assert.doesNotMatch(home, /No shared materials yet/)
  assert.match(home, /directory\.status === 'error'/)
})

test('student class hides empty preview, not the materials destination or loading and errors', () => {
  const student = source('pages/StudentClassPage.jsx')
  const app = source('App.jsx')
  assert.match(student, /resources\.length > 0 \|\| resourceState\.loading/)
  assert.match(student, /announcement \|\| announcementError/)
  assert.match(student, /to=\{classPath \+ '\/resources'\}/)
  assert.match(student, /Could not refresh class materials:/)
  assert.match(student, /setResourceRefresh/)
  assert.match(app, /path="\/student\/classes\/:classId\/resources"/)
})

test('teacher home has one lesson-history surface and keeps retries and teaching access', () => {
  const teacher = source('pages/ClassOverviewPage.jsx')
  const app = source('App.jsx')
  assert.match(teacher, /function TeachingHomeHero/)
  assert.match(teacher, /Ready to teach\?/)
  assert.match(teacher, /Teach on this device/)
  assert.match(teacher, /function RecentLessonsCard/)
  assert.match(teacher, /memories\.length > 0 \|\| memoryLoading \|\| memoryError/)
  assert.match(teacher, /Saved lesson history could not be verified/)
  assert.match(teacher, /onRetry=\{retryMemories\}/)
  assert.match(teacher, /Teaching unavailable · \{item\.operationalStatus\}/)
  assert.doesNotMatch(teacher, /Latest saved lesson/)
  assert.match(app, /path="\/classes\/:classId\/memories"/)
})

test('platform overview keeps all statistics, but shows actionable queues first', () => {
  const admin = source('pages/AdminOverviewPage.jsx')
  assert.match(admin, /aria-label="Platform priorities"/)
  assert.match(admin, /to="\/staff-console-9f3c2a71\/teaching"/)
  assert.match(admin, /to="\/staff-console-9f3c2a71\/support"/)
  assert.match(admin, /to="\/staff-console-9f3c2a71\/subscriptions"/)
  assert.match(admin, /More platform statistics/)
  for (const label of ['Accounts', 'Teaching access', 'Classes', 'Resources', 'Class Memories', 'Stored files']) {
    assert.ok(admin.includes('label="' + label + '"'), 'missing metric ' + label)
  }
  assert.match(admin, /data\.active_sessions\.length > 0/)
  assert.match(admin, /data\.recent_classes\.length > 0/)
})

test('library preserves quota, upload and sharing, with storage details collapsed', () => {
  const library = source('pages/LibraryPage.jsx')
  assert.match(library, /<details className="mt-2 w-fit max-w-full/)
  assert.match(library, /resources\.length > 0 && <div/)
  assert.match(library, /<section className="mt-5 overflow-hidden rounded-panel/)
  assert.match(library, /quickFilters\.map/)
  assert.match(library, /moreFilters\.map/)
  assert.doesNotMatch(library, /Upload first resource/)
  assert.match(library, /Library original file storage budget/)
  assert.match(library, /role="progressbar"/)
  assert.match(library, /formatLibraryBytes\(storageUsage\.used\)/)
  assert.match(library, /formatLibraryBytes\(storageUsage\.quota\)/)
  assert.match(library, /onClick=\{\(\) => fileInputRef\.current\?\.click\(\)\}/)
  assert.match(library, /onToggleShare/)
  assert.match(library, /onManage/)
})
