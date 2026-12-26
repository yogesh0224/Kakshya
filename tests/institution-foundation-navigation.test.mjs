import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { shouldBlockInstitutionHistory } from '../src/lib/institutionHistoryGuard.js'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution navigation preserves identity and uses a single section bar', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(page, /selectedOrganization\?\.name/)
  assert.equal((page.match(/aria-label="Institution sections"/g) || []).length, 1)
  assert.match(page, /next === activeTab \|\| !await canLeaveInstitution\(\)/)
  assert.match(page, /id === selectedId \|\| !await canLeaveInstitution\(\)/)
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
  assert.match(shell, /event\.preventDefault\(\)\s+event\.stopPropagation\(\)/)
  assert.match(shell, /if \(allowed === false .* return[\s\S]+anchor\.click\(\)/)
})
test('dirty date editor cannot be silently replaced by another editor', () => {
  const date = read('src/components/TimetableDatePage.jsx')
  const workspace = read('src/components/TimetableWorkspace.jsx')
  assert.match(date, /if \(editingRule \|\| extraDraft\) return/)
  assert.match(date, /disabled=\{saving \|\| hasOpenEditor/)
  assert.match(date, /Discard unsaved changes for this date/)
  assert.match(workspace, /if \(saving \|\| saveLock\.current\) return false/)
  assert.match(workspace, /dateDirtyRef\.current \|\| extraDraft/)
})

test('dirty institution history blocks before the editor can unmount', () => {
  const currentLocation = { pathname: '/institutions', search: '?org=a&tab=classroom&ttView=weekly', hash: '' }
  const previous = { pathname: '/institutions', search: '?org=a&tab=classroom', hash: '' }
  for (const nextLocation of [previous, { pathname: '/app', search: '', hash: '' },
    { ...currentLocation, search: '?org=b&tab=classroom&ttView=weekly' },
    { ...currentLocation, search: '?org=a&tab=classroom&ttView=date&ttDate=2026-11-29' }]) {
    const transition = { currentLocation, nextLocation, historyAction: 'POP' }
    assert.equal(shouldBlockInstitutionHistory(transition, true), true)
    assert.equal(shouldBlockInstitutionHistory(transition, false), false)
    assert.equal(shouldBlockInstitutionHistory({ ...transition, historyAction: 'PUSH' }, true), false)
  }
  assert.equal(shouldBlockInstitutionHistory({ currentLocation, nextLocation: currentLocation, historyAction: 'POP' }, true), false)
  const page = read('src/pages/InstitutionPage.jsx')
  const app = read('src/App.jsx')
  assert.match(app, /createBrowserRouter\(/)
  assert.match(app, /<RouterProvider router=\{appRouter\}/)
  assert.match(page, /useBlocker\(useCallback/)
  assert.match(page, /if \(allowed\) historyBlocker\.proceed\(\)/)
  assert.match(page, /historyBlocker\.reset\(\)/)
  const workspace = read('src/components/TimetableWorkspace.jsx')
  assert.doesNotMatch(workspace, /viewRef\.current = 'weekly'|viewRef\.current = 'date'/)
})
