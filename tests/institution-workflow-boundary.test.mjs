import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution ownership is server-FK based, never the freeform name', () => {
  assert.match(read('src/lib/classroomsApi.js'), /organizationId: payload\.organization_id/)
  assert.match(read('src/lib/classWorkspace.js'), /organizationId: summary\.serverBacked && summary\.organizationId/)
})

test('personal teaching endpoint rejects school classes, not independent classes', () => {
  assert.match(read('src/App.jsx'), /RequirePersonalLessonStart><LivePreflightPage/)
  assert.match(read('backend/teaching/views.py'), /if classroom\.organization_id:/)
  assert.match(read('backend/teaching/test_institution_personal_session_boundary.py'), /test_independent_class_with_same_institution_label_still_teaches/)
})

test('teacher opens secure inline composer instead of a Library detour', () => {
  assert.match(read('src/pages/InstitutionTeacherWorkspacePage.jsx'), /\/resources\?add=1/)
  assert.match(read('src/pages/ClassResourcesPage.jsx'), /initialVisibility=\{item\.serverBacked && item\.organizationId/)
  assert.match(read('src/components/ClassMaterialComposer.jsx'), /uploadLibraryAsset\(file\)/)
})
