import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('surviving startup effect refreshes a verified superseding identity without old parallel data', () => {
  const app = read('src/App.jsx')
  const block = app.slice(app.indexOf('if (result.superseded)'), app.indexOf('if (result.unavailable)'))
  assert.match(block, /const current = getAuthSession\(\)/)
  assert.match(block, /current\?\.authSource === 'django' && !current.mustChangePassword/)
  assert.match(block, /refreshClassroomDirectory\(\)/)
  assert.doesNotMatch(block, /classesRequest/)
  assert.match(block, /setAuthReady\(true\)/)
  assert.match(read('src/lib/classroomStartup.js'), /\|\| session.mustChangePassword/)
})

test('restore rehearsal streams the dump with the database service client and retains fail-fast verification', () => {
  const workflow = read('.github/workflows/backend-ci.yml')
  const restore = workflow.slice(workflow.indexOf('name: Exercise PostgreSQL backup'), workflow.indexOf('name: SQLite local-development'))
  assert.ok(restore.includes('POSTGRES_CONTAINER: ${{ job.services.postgres.id }}'))
  assert.match(restore, /docker exec -i .*"\$POSTGRES_CONTAINER" "\$@"/)
  assert.match(restore, /pg16 pg_dump --format=custom .* > "\$backup"/)
  assert.match(restore, /pg16 pg_restore --exit-on-error .* < "\$backup"/)
  assert.match(restore, /verify_db "\$restore_db"/)
  assert.match(restore, /trap cleanup EXIT/)
})
