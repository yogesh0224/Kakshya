import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { safeExternalHttpUrl } from '../src/lib/safeExternalHttpUrl.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('only credential-free HTTP(S) links become outbound browser URLs', () => {
  assert.equal(safeExternalHttpUrl('https://example.com/path?a=1'), 'https://example.com/path?a=1')
  assert.equal(safeExternalHttpUrl('http://example.com/lesson'), 'http://example.com/lesson')
  assert.equal(safeExternalHttpUrl('   https://example.com/   '), 'https://example.com/')
  for (const value of [
    'javascript:alert(1)', 'data:text/html,Hello', 'file:///etc/passwd',
    'ftp://example.com/notes', '//example.com/notes', 'https://user@example.com/path',
    'https://user:secret@example.com/path', 'http://a:b@internal.local/',
    'https://example.com:99999', 'https://example.com\\@malicious.example/',
    'https://example.com/abc\nnext', '', null, 123,
  ]) {
    assert.equal(safeExternalHttpUrl(value), '', String(value))
  }
})

test('historic unsafe links are redacted in Django resource representations and previews', () => {
  const guard = read('backend/classrooms/external_links.py')
  const serializer = read('backend/classrooms/serializers.py')
  const views = read('backend/classrooms/views.py')
  const regressions = read('backend/classrooms/test_library_link_security.py')
  assert.match(guard, /def safe_external_http_url\(value\):/)
  assert.match(guard, /parsed\.scheme\.lower\(\) not in \("http", "https"\)/)
  assert.match(guard, /parsed\.username is not None or parsed\.password is not None/)
  assert.match(serializer, /def to_representation\(self, instance\):[\s\S]*?output\["source_url"\] = safe_external_http_url\(instance\.source_url\)/)
  assert.match(serializer, /if not safe_external_http_url\(source_url\):/)
  assert.match(views, /"source_url": safe_external_http_url\(resource\.source_url\)/)
  assert.match(regressions, /def test_legacy_unsafe_link_is_not_exposed_as_clickable_url/)
  assert.match(regressions, /self\.assertEqual\(resource\.source_url, url\)/)
})

test('resource viewers and all link creation paths independently reject unsafe hrefs', () => {
  const surface = read('src/components/ResourceDocumentSurface.jsx')
  const preview = read('src/lib/resourcePreviewApi.js')
  const resource = read('src/lib/classResourcesApi.js')
  const compose = read('src/components/ClassMaterialComposer.jsx')
  assert.match(surface, /const url = safeExternalHttpUrl\(preview\.sourceUrl\)/)
  assert.match(surface, /href=\{url\}/)
  assert.match(surface, /rel="noopener noreferrer"/)
  assert.match(surface, /This link is unavailable/)
  assert.match(preview, /sourceUrl: safeExternalHttpUrl\(payload\.source_url\)/)
  assert.match(resource, /const sourceUrl = safeExternalHttpUrl\(payload\.source_url\)/)
  assert.match(resource, /kind === 'link'[\s\S]*?safeExternalHttpUrl\(linkUrl\(resource\)\)/)
  assert.match(compose, /!safeExternalHttpUrl\(url\)/)
})
