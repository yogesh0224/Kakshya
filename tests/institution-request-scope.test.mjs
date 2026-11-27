import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInstitutionRequestScope } from '../src/lib/institutionRequestScope.js'

test('only the newest overview response in a scope can update records', () => {
  const scope = createInstitutionRequestScope('account-a', 'school-a')
  const first = scope.beginRead()
  const latest = scope.beginRead()
  assert.equal(scope.isLatestRead(first), false)
  assert.equal(scope.isLatestRead(latest), true)
})

test('institution switch or account switch invalidates old response and write', () => {
  const a = createInstitutionRequestScope('account-a', 'school-a')
  const ticket = a.beginRead()
  assert.equal(a.beginWrite(), true)
  assert.equal(a.beginWrite(), false)
  assert.equal(a.isActive('account-b', 'school-a'), false)
  assert.equal(a.isActive('account-a', 'school-b'), false)
  a.invalidate()
  const b = createInstitutionRequestScope('account-a', 'school-b')
  assert.equal(a.isLatestRead(ticket), false)
  assert.equal(a.isActive('account-a', 'school-a'), false)
  assert.equal(a.beginWrite(), false)
  assert.equal(b.beginWrite(), true)
  b.endWrite()
  assert.equal(b.beginWrite(), true)
})

test('institution page binds responses, modal errors, and successful writes to scope', () => {
  const source = readFileSync(new URL('../src/pages/InstitutionPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /<InstitutionWorkspace key=\{accountId\}/)
  assert.match(source, /overviewRecord\?\.id === selectedId/)
  assert.match(source, /scope\.invalidate\(\)/)
  assert.match(source, /!isCurrent\(scope\) \|\| !scope\.isLatestRead\(ticket\)/)
  assert.match(source, /if \(!isCurrent\(scope\)\) return false/)
  assert.match(source, /onSuccess\?\.\(result\.data\)[\s\S]*?await refresh\(scope\.orgId\)/)
  assert.match(source, /if \(modal\) setDialogError\(message\)/)
  assert.match(source, /\{dialogError \? <p role="alert"/)
  assert.match(source, /Retry institution records/)
  assert.match(source, /scope\.endWrite\(\)/)
})
