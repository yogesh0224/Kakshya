// Read Vite's generated manifest and emitted files. No application imports,
// network, server, database, or extra dependencies.
import { readFileSync, realpathSync } from 'node:fs'
import { resolve, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const array = value => Array.isArray(value) ? value : []
const sums = rows => ({
  files: rows.length,
  raw_bytes: rows.reduce((sum,row) => sum + row.raw_bytes, 0),
  gzip_bytes: rows.reduce((sum,row) => sum + row.gzip_bytes, 0),
})

export function staticClosure(manifest, entries) {
  const seen = new Set()
  const scripts = new Set()
  const styles = new Set()
  const assets = new Set()
  function visit(key) {
    if (seen.has(key)) return
    const record = manifest[key]
    if (!record || typeof record.file !== 'string') throw new Error('Missing manifest entry: ' + key)
    seen.add(key)
    if (/\.m?js$/.test(record.file)) scripts.add(record.file)
    else if (/\.css$/.test(record.file)) styles.add(record.file)
    else assets.add(record.file)
    for (const css of array(record.css)) styles.add(css)
    for (const asset of array(record.assets)) assets.add(asset)
    for (const dependency of array(record.imports)) visit(dependency)
    // dynamicImports are deliberately excluded from startup.
  }
  for (const entry of entries) visit(entry)
  return { scripts:[...scripts].sort(), styles:[...styles].sort(), assets:[...assets].sort() }
}

export function bundleReport(manifest, readBytes) {
  const entryKeys = Object.keys(manifest).filter(key => manifest[key]?.isEntry === true)
  if (!entryKeys.length) throw new Error('No entry points in Vite manifest')
  const cache = new Map()
  function measure(file) {
    if (!cache.has(file)) {
      const bytes = readBytes(file)
      cache.set(file,{ file,raw_bytes:bytes.length,gzip_bytes:gzipSync(bytes,{level:9}).length })
    }
    return cache.get(file)
  }
  function summarize(closure) {
    return {
      javascript: sums(closure.scripts.map(measure)),
      css: sums(closure.styles.map(measure)),
      // Fonts/images/worker references are not guaranteed to be fetched at
      // startup. Report separately; do not add to JS/CSS transfer estimate.
      referenced_assets: sums(closure.assets.map(measure)),
    }
  }
  const startup = staticClosure(manifest,entryKeys)
  const routes = Object.keys(manifest).filter(key => manifest[key]?.isDynamicEntry === true)
    .sort().map(key => {
      const closure = staticClosure(manifest,[key])
      const extra = {
        scripts:closure.scripts.filter(file => !startup.scripts.includes(file)),
        styles:closure.styles.filter(file => !startup.styles.includes(file)),
        assets:closure.assets.filter(file => !startup.assets.includes(file)),
      }
      return { entry:key, cold_static_closure:summarize(closure), additional_after_entry:summarize(extra) }
    })
  const all = staticClosure(manifest,Object.keys(manifest))
  const largest = [...all.scripts,...all.styles,...all.assets].map(measure)
    .sort((a,b) => b.raw_bytes-a.raw_bytes || a.file.localeCompare(b.file)).slice(0,10)
  return {
    scope:'Vite manifest static graph; estimated gzip, not browser traffic',
    entry_points:entryKeys.sort(),
    startup:summarize(startup),
    dynamic_entries:routes,
    largest_manifest_files:largest,
  }
}

function main() {
  const root = realpathSync(fileURLToPath(new URL('../dist/',import.meta.url)))
  const manifest = JSON.parse(readFileSync(resolve(root,'.vite/manifest.json'),'utf8'))
  const report = bundleReport(manifest,file => {
    if (typeof file !== 'string' || isAbsolute(file) || file.includes('\\')) throw new Error('Invalid manifest file')
    const target = realpathSync(resolve(root,file))
    const rel = relative(root,target)
    if (!rel || rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel)) throw new Error('Manifest file outside dist')
    return readFileSync(target)
  })
  process.stdout.write(JSON.stringify(report,null,2)+'\n')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
