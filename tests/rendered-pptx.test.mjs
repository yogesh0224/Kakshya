import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isAllowedProtectedPdfUrl } from '../src/lib/protectedPdfUrls.js'

test('converted decks use only authorized relative PDF locations', () => {
  const a = '11111111-1111-4111-8111-111111111111'
  const b = '22222222-2222-4222-8222-222222222222'
  const c = '33333333-3333-4333-8333-333333333333'
  const classPdf = '/api/resources/' + a + '/rendered/'
  const institutionPdf = '/api/institutions/' + b + '/memories/' +
    c + '/resources/' + a + '/rendered/'
  assert.equal(isAllowedProtectedPdfUrl(classPdf), true)
  assert.equal(isAllowedProtectedPdfUrl(institutionPdf), true)
  assert.equal(isAllowedProtectedPdfUrl(classPdf + '?other=1'), false)
  assert.equal(isAllowedProtectedPdfUrl(institutionPdf + '#page=1'), false)
})


test('PPTX manifest validates each open archive once without bypassing standalone member safety', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const safety = read('backend/classrooms/file_safety.py')
  const previews = read('backend/classrooms/previews.py')
  assert.match(safety, /class ValidatedPptxReader:[\s\S]*?def __init__\(self, archive\):\s*validate_pptx_archive\(archive\)/)
  assert.match(safety, /def safe_pptx_member[\s\S]*?return ValidatedPptxReader\(archive\)\.read\(path, media_only=media_only\)/)
  assert.match(safety, /reader = ValidatedPptxReader\(archive\)[\s\S]*?xml = reader\.read\("ppt\/presentation\.xml"\)/)
  const manifest = previews.slice(previews.indexOf('def pptx_manifest('), previews.indexOf('def pdf_manifest('))
  assert.match(manifest, /with zipfile\.ZipFile\(file_handle\) as archive:\s*reader = ValidatedPptxReader\(archive\)/)
  assert.equal((manifest.match(/ValidatedPptxReader\(archive\)/g) || []).length, 1)
  assert.doesNotMatch(manifest, /safe_pptx_member\(|validate_pptx_archive\(/)
  assert.match(previews, /ET\.fromstring\(reader\.read\(path\)\)/)
  assert.match(previews, /safe_pptx_member\(archive, path, media_only=True\)/)
})


test('original preview memo is gated and only caches detached content-verified manifests', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const cache = read('backend/classrooms/preview_cache.py')
  const previews = read('backend/classrooms/previews.py')
  assert.match(read('backend/kakshya/settings.py'), /KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED = False/)
  assert.match(cache, /sha256\(data\)\.digest\(\)/)
  assert.match(cache, /manifest = parser\(BytesIO\(data\)\)/)
  assert.match(cache, /return json\.loads\(payload\)/)
  assert.match(cache, /MAX_CACHE_BYTES = 2 \* 1024 \* 1024/)
  assert.match(previews, /with resource\.asset\.rendered_pdf\.open\("rb"\) as converted:\s*result = pdf_manifest\(converted\)/)
  assert.match(previews, /handle = resource\.asset\.file\.open\("rb"\)[\s\S]*?result = original_preview\(resource, handle, pdf_manifest\)/)
  assert.match(read('backend/classroom_access/board_materials.py'), /shift, resource = self\.material\(request, shift_id, resource_id\)[\s\S]*?payload = resource_preview_manifest\(resource\)/)
})
