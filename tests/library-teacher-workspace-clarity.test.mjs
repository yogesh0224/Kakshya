import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('library presents one resource surface, compact filters, and short guidance', () => {
  const page = read('src/pages/LibraryPage.jsx')
  const primary = page.match(/const quickFilters = \[([\s\S]*?)\n\]/)?.[1] || ''
  const secondary = page.match(/const moreFilters = \[([\s\S]*?)\n\]/)?.[1] || ''
  assert.equal((primary.match(/\['/g) || []).length, 4)
  assert.equal((secondary.match(/\['/g) || []).length, 5)
  assert.match(page, /quickFilters\.map/)
  assert.match(page, /moreFilters\.map/)
  assert.match(page, /aria-pressed=\{filter === id\}/)
  assert.match(page, /aria-label="Library filters"/)
  assert.match(page, /placeholder="Search resources"/)
  assert.match(page, /<option value="" disabled>More filters<\/option>/)
  assert.match(page, /<h2 className="text-\[16px\] font-semibold text-ink">Resources<\/h2>/)
  assert.doesNotMatch(page, /Keep reusable teaching resources here|Showing \{filtered\.length\} of/)
})

test('library preserves upload, class sharing, storage disclosure, and management', () => {
  const page = read('src/pages/LibraryPage.jsx')
  assert.match(page, /ref=\{fileInputRef\}/)
  assert.match(page, /onChange=\{handleUpload\}/)
  assert.match(page, /ref=\{linkButtonRef\}/)
  assert.match(page, /onClick=\{\(\) => setLinkOpen\(true\)\}/)
  assert.match(page, /onToggleShare=\{\(\) => \{/)
  assert.match(page, /onManage=\{\(\) => \{/)
  assert.match(page, /aria-label=\{'Manage ' \+ item\.name\}/)
  assert.match(page, /aria-label="Library original file storage budget"/)
  assert.match(page, /role="progressbar"/)
  assert.match(page, /item\.classes\.slice\(0, 2\)/)
  assert.match(page, /Upload a file or add a link/)
})

test('teacher home has classes ahead of classroom setup and no duplicated tab navigation', () => {
  const page = read('src/pages/InstitutionTeacherWorkspacePage.jsx')
  const start = page.indexOf("activeTab === 'home'")
  const classes = page.indexOf('id="teacher-home-classes"', start)
  const pin = page.indexOf("Today's PIN", start)
  const approval = page.indexOf('Approve a classroom', start)
  assert.ok(start >= 0 && classes > start && pin > classes && approval > pin)
  assert.match(page, /data\.classes\.slice\(0, 4\)/)
  assert.match(page, /data\.shifts\?\.length > 0/)
  assert.match(page, /validTabs\.includes\(params\.get\('tab'\)\)/)
  assert.match(page, /Back to institution/)
  assert.doesNotMatch(page, /Institution teacher sections/)
  assert.match(page, /What can the board access\?/)
  assert.match(page, /Room boards can only present permitted materials/)
  assert.doesNotMatch(page, /When a coordinator launches a class|Generate a PIN once each morning/)
})

test('library dialogs use concise copy without changing sharing or deletion safety', () => {
  const page = read('src/pages/LibraryPage.jsx')
  assert.match(page, /<h2 id="library-share-title"[^>]*>Add to a class<\/h2>/)
  assert.match(page, /Choose a class/)
  assert.match(page, /useState\('teacher-private'\)/)
  assert.match(page, /visibilityHint\(visibility\)/)
  assert.match(page, /disabled=\{!selectedClass \|\| Boolean\(sharingClassId\)\}/)
  assert.match(page, /<h2 id="library-manage-title"[^>]*>Manage resource<\/h2>/)
  assert.match(page, /const canDelete = !item\.serverAsset \|\| classCount === 0/)
  assert.match(page, /Permanently delete/)
  assert.match(page, /Saved on this device\. Class attachments are separate/)
  assert.doesNotMatch(page, /Share an existing Library file|Library file management|Save a web resource to share into your classes/)
})

test('Library hides unrelated global class shortcuts without affecting other routes', () => {
  const shell = read('src/components/WorkspaceShell.jsx')
  const page = read('src/pages/LibraryPage.jsx')
  assert.match(shell, /const showClassShortcuts = mode !== 'study' && location\.pathname !== '\/library'/)
  assert.match(shell, /\{showClassShortcuts && location\.pathname !== '\/teach' &&/)
  assert.match(shell, /\{showClassShortcuts \? \(/)
  assert.match(page, /Upload files/)
  assert.match(page, /Add link/)
})

test('shared sidebar does not repeat the profile already available in topbar', () => {
  const shell = read('src/components/WorkspaceShell.jsx')
  const sidebar = shell.slice(shell.indexOf('function WorkspaceSidebar('), shell.indexOf('function WorkspaceTopbar('))
  const topbar = shell.slice(shell.indexOf('function WorkspaceTopbar('))
  assert.doesNotMatch(sidebar, /initialsFromName\(session\?\.name\)/)
  assert.match(sidebar, /label: 'Settings', icon: Settings, to: '\/settings\/profile'/)
  assert.match(topbar, /initialsFromName\(session\?\.name\)/)
  assert.match(topbar, /logoutFromKakshya\(\)/)
  assert.match(shell, /aria-label="Mobile workspace navigation"/)
})
