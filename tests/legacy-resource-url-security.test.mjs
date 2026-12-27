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

test('saved and online resource hyperlinks accept only supported file routes or explicit safe reference links', async () => {
  const { safeResourceFileUrl, safeSnapshotResourceUrl, isAllowedOfflineResourceUrl } =
    await import('../src/lib/resourceNavigation.js')
  const id = '11111111-1111-4111-8111-111111111111'
  const file = '/api/resources/' + id + '/file/'
  const board = '/api/classroom-access/shifts/' + id + '/teaching/materials/' + id + '/file/'
  assert.equal(safeResourceFileUrl(file), file)
  assert.equal(safeResourceFileUrl(board), board)
  assert.equal(safeResourceFileUrl('/resources/dbms-notes-v2.pdf'), '/resources/dbms-notes-v2.pdf')
  assert.equal(safeSnapshotResourceUrl('link', 'https://example.org/lesson'), 'https://example.org/lesson')
  assert.equal(isAllowedOfflineResourceUrl(file), true)
  assert.equal(isAllowedOfflineResourceUrl(board), false)
  for (const url of [
    'javascript:alert(1)', 'data:text/html,example', 'blob:https://example.org/id',
    'https://example.org/file.pdf', '//example.org/file.pdf', '/admin/',
    file + '?next=1', file + '#page=2', file + '\n', file + '\r', file + ' ',
    '/resources/unknown.pdf', '/resources/../admin/', null, {},
  ]) {
    assert.equal(safeResourceFileUrl(url), '', String(url))
    assert.equal(safeSnapshotResourceUrl('pdf', url), '', String(url))
    assert.equal(isAllowedOfflineResourceUrl(url), false, String(url))
  }
  assert.equal(safeSnapshotResourceUrl('link', 'javascript:alert(1)'), '')
  const student = read('src/components/StudentStudyWorkspace.jsx')
  const memory = read('src/components/TeachingContextSurface.jsx')
  assert.match(student, /safeExternalHttpUrl\(resource\.sourceUrl \|\| resource\.detail \|\| ''\)/)
  assert.match(student, /const originalFileUrl = safeResourceFileUrl\(fileUrl\)/)
  assert.match(student, /href=\{originalFileUrl\}/)
  assert.doesNotMatch(student, /href=\{fileUrl\}/)
  assert.match(memory, /safeSnapshotResourceUrl\(snapshot\.resourceKind, snapshot\.sourceUrl\)/)
  assert.match(memory, /href=\{originalFileUrl\}/)
  assert.doesNotMatch(memory, /href=\{snapshot\.sourceUrl\}/)
})

test('offline cache rejects external URLs, non-document content and unsafe historic cached responses', async () => {
  const { cacheResourceFile, hasCachedResourceFile, readCachedResourceFile } =
    await import('../src/lib/offlineResourceCache.js')
  const file = '/api/resources/11111111-1111-4111-8111-111111111111/file/'
  const descriptors = Object.fromEntries(['window', 'caches', 'fetch'].map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  const records = new Map()
  let fetched = []
  let response
  const store = {
    match: async key => records.get(key)?.clone(),
    put: async (key, value) => { records.set(key, value.clone()) },
    delete: async key => records.delete(key),
  }
  const install = (key, value) => Object.defineProperty(globalThis, key, {
    value, writable: true, configurable: true,
  })
  const materialResponse = type => new Response('synthetic bytes', {
    headers: { 'content-type': type },
  })
  try {
    install('window', { caches: true, localStorage: { getItem: () => '{"userId":"synthetic"}' } })
    install('caches', { open: async () => store })
    install('fetch', async (url, options) => { fetched.push({ url, options }); return response.clone() })
    for (const url of ['https://example.org/file.pdf', '//example.org/file.pdf', '/api/auth/csrf/', file + '\n']) {
      assert.equal((await cacheResourceFile(url)).ok, false)
    }
    assert.equal(fetched.length, 0)
    for (const type of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'application/javascript',
      'application/octet-stream', 'text/plain']) {
      response = materialResponse(type)
      assert.deepEqual(await cacheResourceFile(file), { ok: false, reason: 'invalid-file' })
      records.set(file, response.clone())
      assert.equal(await hasCachedResourceFile(file), false)
      assert.equal(await readCachedResourceFile(file), null)
    }
    for (const type of ['application/pdf', 'image/png', 'image/jpeg', 'image/webp',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation']) {
      response = materialResponse(type)
      assert.deepEqual(await cacheResourceFile(file), { ok: true })
      assert.equal(await hasCachedResourceFile(file), true)
      assert.equal((await readCachedResourceFile(file)).type, type)
    }
    assert.ok(fetched.every(({ url, options }) => url === file &&
      options.credentials === 'same-origin' && options.redirect === 'error'))
  } finally {
    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    }
  }
})
