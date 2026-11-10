import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('institution page can retry a failed initial listing without changing its URL', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  assert.match(page, /listRetryAttempt, setListRetryAttempt\] = useState\(0\)/)
  assert.match(page, /useEffect\(\(\) => \{[\s\S]*?listInstitutions\(\)\.then/)
  assert.match(page, /\}, \[listRetryAttempt\]\)/)
  assert.match(page, /setListRetryAttempt\(\(attempt\) => attempt \+ 1\)/)
  assert.match(page, /Retry loading institutions/)
  assert.match(page, /!list && !loading/)
})

test('institution fetch preserves server errors but distinguishes timeout from network failure', () => {
  const api = read('src/lib/institutionApi.js')
  assert.match(api, /timeoutMs: 15000/)
  assert.match(api, /response\.ok \? \{ ok: true, data: payload \}/)
  assert.match(api, /error\?\.name === 'AbortError'/)
  assert.match(api, /error\?\.name === 'TimeoutError'/)
  assert.match(api, /error instanceof TypeError/)
  assert.match(api, /The institution request timed out/)
  assert.match(api, /Could not reach the institution API/)
})

test('retry does not navigate away from the coordinator classroom URL', () => {
  const page = read('src/pages/InstitutionPage.jsx')
  const retry = page.slice(page.indexOf('Retry loading institutions') - 175,
    page.indexOf('Retry loading institutions') + 100)
  assert.doesNotMatch(retry, /navigate\(|setSearchParams\(|window\.location/)
})
