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
  assert.match(previews, /return parse_pptx_xml\(reader\.read\(path\)\)/)
  assert.match(safety, /def parse_pptx_xml\(data\):\s*return ET\.fromstring\(data, parser=ET\.XMLParser\(target=BoundedTreeBuilder\(\)\)\)/)
  assert.match(previews, /safe_pptx_member\(archive, path, media_only=True\)/)
})
