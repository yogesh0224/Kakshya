import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { staticClosure, bundleReport } from '../scripts/keop_bundle_report.mjs'

const manifest = {
  'index.html':{file:'assets/main.js',isEntry:true,imports:['shared'],dynamicImports:['classes'],css:['assets/main.css']},
  shared:{file:'assets/shared.js',imports:['cycle'],css:['assets/main.css']},
  cycle:{file:'assets/cycle.js',imports:['shared']},
  classes:{file:'assets/classes.js',isDynamicEntry:true,imports:['shared'],css:['assets/classes.css']},
}
const read = () => Buffer.from('synthetic')

test('bundle report follows static dependencies once and excludes dynamic routes from startup', () => {
  assert.deepEqual(staticClosure(manifest,['index.html']),{
    scripts:['assets/cycle.js','assets/main.js','assets/shared.js'],
    styles:['assets/main.css'],assets:[],
  })
  const report = bundleReport(manifest,read)
  assert.equal(report.startup.javascript.files,3)
  assert.equal(report.startup.javascript.raw_bytes,27)
  assert.equal(report.startup.css.files,1)
  assert.equal(report.dynamic_entries[0].cold_static_closure.javascript.files,3)
  assert.equal(report.dynamic_entries[0].additional_after_entry.javascript.files,1)
  assert.equal(report.dynamic_entries[0].additional_after_entry.css.files,1)
})
test('bundle report rejects missing entry and missing dependency rather than understating bytes', () => {
  assert.throws(()=>bundleReport({},read),/No entry points/)
  assert.throws(()=>staticClosure({...manifest,shared:{file:'shared.js',imports:['missing']}},['index.html']),/Missing manifest entry/)
})
test('class directory is lazy while public landing and primary dashboard stay eager', () => {
  const app = readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8')
  assert.match(app,/const UnifiedClassesPage = lazy\(\(\) => import\('\.\/pages\/UnifiedClassesPage'\)\)/)
  assert.match(app,/import PublicLandingPage from '\.\/pages\/PublicLandingPage'/)
  assert.match(app,/import WorkspaceHome from '\.\/pages\/WorkspaceHome'/)
  assert.match(app,/<Route path="\/classes" element={<RequireAuth><UnifiedClassesPage \/><\/RequireAuth>} \/>/)
  assert.match(app,/<Suspense fallback=\{<LoadingWorkspace \/>\}>/)
})
