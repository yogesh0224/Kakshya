import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAllowedProtectedPdfUrl } from '../src/lib/protectedPdfUrls.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const uuid = 'd715787b-4a25-422e-a190-0edcf829817a'
const resource = 'b93b837a-962c-4181-a7d5-c63240481d63'
const prefix = '/api/classroom-access/shifts/' + uuid + '/teaching/materials/' + resource + '/'

test('restricted board PDF URLs permit only same-origin class-scoped file routes', () => {
  assert.equal(isAllowedProtectedPdfUrl(prefix + 'file/'), true)
  assert.equal(isAllowedProtectedPdfUrl(prefix + 'rendered/'), true)
  for (const url of [
    'https://example.org' + prefix + 'file/',
    prefix + 'file/?download=1',
    prefix + 'preview/',
    prefix + 'pptx-media/',
    '/api/classroom-access/shifts/' + uuid + '/teaching/materials/',
    prefix.replace(uuid, '../'),
  ]) assert.equal(isAllowedProtectedPdfUrl(url), false, url)
})

test('PIN-only resource endpoints never grant personal login or upload capability', () => {
  const views = read('backend/classroom_access/board_materials.py')
  const urls = read('backend/classroom_access/urls.py')
  assert.match(views, /class BoardMaterialAPIView\(ClassOnlyAPIView\)/)
  assert.match(views, /def current_board_material_owner\(/)
  assert.match(views, /_require_board_binding\(state, now=now, \*\*board\)/)
  assert.match(views, /eligible_teacher\(teacher, shift.classroom\)/)
  assert.match(views, /pin_generation=issued\.generation/)
  assert.match(views, /revoked_at__isnull=True/)
  assert.match(views, /classroom=shift.classroom, uploaded_by=teacher/)
  assert.match(views, /asset__uploaded_by=teacher/)
  assert.match(views, /"Cache-Control"\] = "private, no-store"/)
  assert.doesNotMatch(views, /class .*View\([\s\S]*?\n    def (?:post|patch|delete)\(/)
  assert.match(urls, /BoardTeacherMaterialsView\.as_view\(\)/)
  assert.match(urls, /BoardMaterialPreviewView\.as_view\(\)/)
  assert.match(urls, /BoardMaterialFileView\.as_view\(\)/)
  assert.match(urls, /BoardMaterialRenderedView\.as_view\(\)/)
  assert.match(urls, /BoardMaterialMediaView\.as_view\(\)/)
})

test('board preview paths are rewritten away from personal-account APIs', () => {
  const backend = read('backend/classroom_access/board_materials.py')
  const api = read('src/lib/classroomAccessApi.js')
  const document = read('src/components/ResourceDocumentSurface.jsx')
  const presenter = read('src/components/BoardTeacherResourceStage.jsx')
  assert.match(backend, /payload\["file_url"\] = base \+ "file\/"/)
  assert.match(backend, /payload\["file_url"\] = base \+ "rendered\/"/)
  assert.match(backend, /element\["src"\]/)
  assert.match(api, /export const loadBoardTeacherMaterials/)
  assert.match(api, /export async function loadBoardTeacherMaterialPreview/)
  assert.match(presenter, /pdfOwnerKey=\{pdfOwnerKey\}/)
  // Explicit PIN turn ownership must survive personal auth revision changes.
  // Personal PDF owners must include the current verified revision instead
  // of the retired user-ID-only fallback.
  assert.match(presenter, /const pdfOwnerKey = \[\s*'board', shift\.id, shift\.current_teacher_id, shift\.teaching_started_at,\s*\]\.join\(':'\)/)
  assert.match(document, /const ownerKey = props\.pdfOwnerKey \|\| personalPdfOwner\(getAuthSession\(\), authRevision\)/)
  assert.match(document, /key=\{JSON\.stringify\(\[ownerKey, props\.resourceId\]\)\}/)
  assert.match(document, /\{\.\.\.props\} pdfOwnerKey=\{ownerKey\}/)
  assert.match(document, /const userId = pdfOwnerKey/)
  assert.doesNotMatch(document, /pdfOwnerKey \|\| getAuthSession\(\)\?\.userId/)
  const renderer = read('src/lib/pdfCanvasRenderer.js')
  assert.match(renderer, /boardFile !== userId\.startsWith\('board:'\)/)
  assert.match(renderer, /ownerKey === personalPdfOwner\(getAuthSession\(\), getAuthRevision\(\)\)/)
  assert.doesNotMatch(presenter, /fetchResourcePreview|requestKakshya|startServerTeachingSession/)
})

test('board handoff still has no false Class Memory saving badge', () => {
  const stage = read('src/components/SharedBoardTeachingDesk.jsx')
  const teaching = read('backend/classroom_access/teaching_views.py')
  assert.match(stage, /memorySaveState=\{visibleSaveState\}/)
  assert.match(stage, /setMode\('resource'\)/)
  assert.match(stage, /finishBoardTeachingMemory\(/)
  assert.match(stage, /Class Memory checkpoint:/)
  assert.match(teaching, /"class_materials_unlocked": True/)
  assert.match(teaching, /"personal_identity_verified": False/)
  assert.match(teaching, /"private_resources_unlocked": False/)
})
