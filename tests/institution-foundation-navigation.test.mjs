import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution navigation preserves identity and uses a single section bar', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(page, /selectedOrganization\?\.name/)
  assert.equal((page.match(/aria-label="Institution sections"/g) || []).length, 1)
  assert.match(page, /next === activeTab \|\| !canLeaveInstitution\(\)/)
  assert.match(page, /id === selectedId \|\| !canLeaveInstitution\(\)/)
  assert.match(page, /onBeforeNavigate=\{canLeaveInstitution\}/)
})
test('native modal isolates background, restores focus and protects one-time credentials', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(page, /dialog\.showModal\(\)/)
  assert.match(page, /opener\?\.isConnected/)
  assert.match(page, /onCancel=\{\(event\) => \{ event\.preventDefault\(\)/)
  assert.match(page, /modal !== 'credentials' && event.target === event.currentTarget/)
  assert.match(page, /getBoundingClientRect\(\)/)
  assert.match(page, /await navigator\.clipboard\.writeText/)
  assert.match(page, /Could not copy\. Select and copy/)
  assert.match(page, /if \(modal === 'credentials'\) return false/)
})
test('institution shell links and sign-out respect the optional guard', () => {
  const shell = read('src/components/WorkspaceShell.jsx')
  assert.match(shell, /onBeforeNavigate\?\.\(\) === false/)
  assert.match(shell, /onClickCapture=/)
  assert.match(shell, /event\.preventDefault\(\); event\.stopPropagation\(\)/)
})
test('dirty date editor cannot be silently replaced by another editor', () => {
  const date = read('src/components/TimetableDatePage.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  assert.match(date, /if \(editingRule \|\| extraDraft\) return/)
  assert.match(date, /disabled=\{saving \|\| hasOpenEditor/)
  assert.match(date, /Discard unsaved changes for this date/)
  assert.match(workspace, /if \(saving\) return false/)
  assert.match(workspace, /dateDirtyRef\.current \|\| extraDraft/)
})
