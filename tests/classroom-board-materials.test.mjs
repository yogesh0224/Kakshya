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
  assert.equal(isAllowedProtectedPdfUrl(prefix.replace('/shifts/', '/independent/') + 'file/'), true)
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
  assert.match(stage, /<TeachingSaveIndicator state=\{visibleSaveState\}/)
  assert.match(stage, /setMode\('resource'\)/)
  assert.match(stage, /finishBoardTeachingMemory\(/)
  assert.match(stage, /<TeachingSaveIndicator state=\{visibleSaveState\}/)
  assert.match(teaching, /"class_materials_unlocked": True/)
  assert.match(teaching, /"personal_identity_verified": False/)
  assert.match(teaching, /"private_resources_unlocked": False/)
})


const shift = { id: uuid, current_teacher_id: 'teacher-a', teaching_started_at: '2026-12-01T03:00:00.123456Z' }
const receipt = { shift_id: uuid, teacher_id: shift.current_teacher_id, teaching_started_at: shift.teaching_started_at, resource_id: resource }
const pdf = { ...receipt, kind: 'pdf', page_count: 2, file_url: prefix + 'file/' }

test('board preview rejects a different resource or teaching turn and unscoped file routes', async () => {
  const { normalizeBoardMaterialPreview: normalize } = await import('../src/lib/boardMaterialPreview.js')
  assert.equal(normalize(pdf, shift, resource).fileUrl, prefix + 'file/')
  for (const payload of [null, {}, { ...pdf, resource_id: uuid },
    { ...pdf, teacher_id: 'teacher-b' }, { ...pdf, shift_id: resource },
    { ...pdf, teaching_started_at: '2026-12-01T03:00:00.123457Z' },
    { ...pdf, file_url: '/api/resources/' + resource + '/file/' },
    { ...pdf, file_url: prefix.replace(resource, uuid) + 'file/' },
    { ...pdf, file_url: 'https://example.org' + prefix + 'file/' },
    { ...pdf, file_url: prefix + 'file/?download=1' },
    { ...pdf, file_url: prefix + 'rendered/' },
    { ...pdf, page_count: '2' }, { ...pdf, kind: 'html' }]) {
    assert.equal(normalize(payload, shift, resource), null)
  }
})

test('board preview supports scoped image, rendered PowerPoint, original slides and safe links', async () => {
  const { normalizeBoardMaterialPreview: normalize } = await import('../src/lib/boardMaterialPreview.js')
  assert.equal(normalize({ ...pdf, kind: 'image', page_count: 1 }, shift, resource).kind, 'image')
  assert.equal(normalize({ ...pdf, rendered: true, source_kind: 'pptx', file_url: prefix + 'rendered/' }, shift, resource).rendered, true)
  assert.equal(normalize({ ...pdf, rendered: true, source_kind: 'image', file_url: prefix + 'rendered/' }, shift, resource), null)
  const image = { type: 'image', mediaPath: "ppt/media/a b(1).png", src: prefix + 'pptx-media/?path=ppt/media/a%20b%281%29.png' }
  const pptx = { ...receipt, kind: 'pptx', page_count: 1, file_url: '', slides: [{ elements: [image] }] }
  assert.deepEqual(normalize(pptx, shift, resource).slides, pptx.slides)
  for (const replacement of [
    { ...image, src: '/api/resources/' + resource + '/pptx-media/?path=ppt/media/a.png' },
    { ...image, src: prefix + 'pptx-media/?path=ppt/media/other.png' },
    { ...image, src: 'https://example.org/a.png' },
    { ...image, mediaPath: 'ppt/media/../a.png', src: prefix + 'pptx-media/?path=ppt/media/../a.png' },
    { type: 'image', src: image.src },
  ]) assert.equal(normalize({ ...pptx, slides: [{ elements: [replacement] }] }, shift, resource), null)
  const link = { ...receipt, kind: 'link', page_count: 1, source_url: 'https://example.org/lesson' }
  assert.equal(normalize(link, shift, resource).sourceUrl, 'https://example.org/lesson')
  assert.equal(normalize({ ...link, source_url: 'javascript:alert(1)' }, shift, resource).sourceUrl, '')
})

test('preview checks turn identity before painting and rechecks authorization after parsing', () => {
  const api = read('src/lib/classroomAccessApi.js')
  const presenter = read('src/components/BoardTeacherResourceStage.jsx')
  const backend = read('backend/classroom_access/board_materials.py')
  const preview = backend.slice(backend.indexOf('class BoardMaterialPreviewView'), backend.indexOf('class BoardMaterialFileView'))
  assert.match(api, /normalizeBoardMaterialPreview\(response.data, shift, resourceId\)/)
  assert.match(presenter, /loadBoardTeacherMaterialPreview\(\{\s*id: shift.id, independent: shift\.independent, current_teacher_id: shift.current_teacher_id,\s*teaching_started_at: shift.teaching_started_at/)
  const material = backend.slice(backend.indexOf('    def material(self,'), backend.indexOf('    def material_recheck('))
  const recheck = backend.slice(backend.indexOf('    def material_recheck('), backend.indexOf('class BoardTeacherMaterialsView'))
  assert.match(material, /self\.owner\(request, shift_id\)/)
  const owner = backend.slice(backend.indexOf('    def owner('), backend.indexOf('    def material(self,'))
  assert.match(owner, /if self\.independent:[\s\S]*board_access\(request, shift_id\)/)
  assert.match(owner, /current_board_material_owner\(\s*shift_id=shift_id, board=_board_session\(request\), include_state=True/)
  assert.match(material, /resource = _resource_or_denied\(shift, teacher, resource_id\)/)
  assert.match(recheck, /expected = \(teacher\.pk, state\.started_at, _material_identity\(resource\)\)/)
  assert.match(recheck, /_, current_teacher, current_state, current_resource = self\.material\(\s*request, shift_id, resource_id,/)
  assert.match(recheck, /current_teacher\.pk, current_state\.started_at,\s*_material_identity\(current_resource\)/)
  assert.match(recheck, /if current != expected:\s*raise PermissionDenied/)
  assert.match(preview, /shift, teacher, state, resource = self\.material\(request, shift_id, resource_id\)/)
  assert.match(preview, /verify = self\.material_recheck\(request, shift_id, resource_id, teacher, state, resource\)/)
  const parsed = preview.indexOf('resource_preview_manifest(resource)')
  const verified = preview.lastIndexOf('verify()')
  assert.ok(parsed >= 0 && verified > parsed && verified < preview.indexOf('payload.update(receipt)'))
  assert.match(preview, /payload.update\(receipt\)/)
})

test('board material picker rejects private, foreign, duplicate and unknown records', async () => {
  const { verifiedBoardMaterials } = await import('../src/lib/boardCheckpointScheduling.js')
  const shift = { id: 's', class_id: 'c', current_teacher_id: 't', teaching_started_at: '2026-12-02T03:00:00Z' }
  const item = { id: 'r', name: 'Maths', kind: 'pdf', visibility: 'present-only' }
  const receipt = { shift_id: 's', class_id: 'c', teacher_id: 't', teaching_started_at: shift.teaching_started_at, materials: [item] }
  assert.equal(verifiedBoardMaterials(receipt, shift), true)
  assert.equal(verifiedBoardMaterials({ ...receipt, materials: [{ ...item, visibility: 'class-visible' }] }, shift), true)
  for (const value of [{ ...receipt, class_id: 'other' }, { ...receipt, teacher_id: 'other' }, { ...receipt, materials: [item, item] },
    ...['teacher-private', '', 'unknown'].map(visibility => ({ ...receipt, materials: [{ ...item, visibility }] }))]) {
    assert.equal(verifiedBoardMaterials(value, shift), false)
  }
  assert.match(read('src/components/SharedBoardTeachingDesk.jsx'), /invalidMaterials = result.ok && !verifiedBoardMaterials/)
})
