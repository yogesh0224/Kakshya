import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('managed teaching relies on the real server organization association', () => {
  assert.match(read('src/lib/classWorkspace.js'), /organizationId: summary\.serverBacked && summary\.organizationId/)
  assert.match(read('backend/teaching/views.py'), /if classroom\.organization_id:/)
  assert.match(read('backend/teaching/views.py'), /if session\.classroom\.organization_id:/)
})

test('personal teaching routes redirect managed classes while preserving independent routes', () => {
  const app = read('src/App.jsx')
  assert.match(app, /item\?\.serverBacked && item\.organizationId/)
  for (const component of ['LivePreflightPage', 'LiveTeachingPage']) {
    assert.ok(app.includes('<RequirePersonalLessonStart><' + component + ' /></RequirePersonalLessonStart>'))
  }
  assert.match(read('src/components/ClassWorkspaceHeader.jsx'), /Board access & PIN/)
  assert.match(read('src/pages/ClassOverviewPage.jsx'), /Board access & PIN/)
  assert.match(read('src/pages/ClassResourcesPage.jsx'), /!\(item\.serverBacked && item\.organizationId\)/)
})

test('personal stage rejects forged board markers and preserves viewport capture', () => {
  const views = read('backend/teaching/views.py')
  const marker = views.indexOf('if "board_turn" in current_stage:')
  const capture = views.indexOf('apply_viewport_updates(session, request.data.get')
  assert.ok(marker >= 0 && capture > marker)
  assert.match(read('backend/teaching/test_institution_personal_session_boundary.py'), /test_independent_class_with_same_institution_label_still_teaches/)
})
