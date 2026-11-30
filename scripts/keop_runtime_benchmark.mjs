// Synthetic, deterministic JavaScript kernel benchmark. No browser, live
// document, account, storage, network or database access.
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appendInkSamples, appendInkDraftSamples, snapshotInkDraft, inkStrokePath } from '../src/lib/inkStroke.js'
import { eraseInkAlongSegment, createInkEraserGesture } from '../src/lib/annotationEraser.js'
import { pdfRasterScale, PDF_MAX_RASTER_WIDTH, PDF_MAX_RASTER_HEIGHT, PDF_MAX_RASTER_PIXELS } from '../src/lib/pdfPageRaster.js'

const WARMUPS = 2
const REPEATS = 20
const round = value => Number(value.toFixed(3))

export function timingSummary(values) {
  assert.ok(values.length && values.every(value => Number.isFinite(value) && value >= 0))
  const sorted = [...values].sort((a, b) => a - b)
  const at = percentile => round(sorted[Math.ceil(sorted.length * percentile / 100) - 1])
  return {
    samples: sorted.length, min_ms: at(1), max_ms: at(100),
    p50_ms: sorted.length >= 20 ? at(50) : null,
    p95_ms: sorted.length >= 20 ? at(95) : null,
  }
}

function measure(fn) {
  const start = performance.now()
  const output = fn()
  return { output, ms: performance.now() - start }
}

function paired(reference, candidate, verify) {
  const before = [], after = []
  // Alternate order to reduce systematic warm-cache bias, not eliminate it.
  for (let i = -WARMUPS; i < REPEATS; i++) {
    let a, b
    if (i % 2 === 0) {
      a = measure(reference)
      b = measure(candidate)
    } else {
      b = measure(candidate)
      a = measure(reference)
    }
    verify(a.output, b.output)
    if (i >= 0) { before.push(a.ms); after.push(b.ms) }
  }
  return { reference: timingSummary(before), candidate: timingSummary(after), parity: true }
}

export function draftWorkload(batchCount = 1200) {
  assert.ok(Number.isInteger(batchCount) && batchCount >= 1 && batchCount <= 1200)
  const batches = Array.from({ length: batchCount }, (_, i) => {
    const point = { x: 20 + i * 0.6, y: 200 + (i % 7) * 0.5 }
    return [point, { ...point }, { x: NaN, y: 0 }]
  })
  // Simulate one preview for every eight batches, not an actual RAF clock.
  function run(owned) {
    let points = []
    const previews = []
    let copiedPointSlots = 0
    for (let i = 0; i < batches.length; i++) {
      if (owned) {
        appendInkDraftSamples(points, batches[i])
      } else {
        copiedPointSlots += points.length
        points = appendInkSamples(points, batches[i])
      }
      if ((i + 1) % 8 === 0 || i === batches.length - 1) {
        if (owned) {
          copiedPointSlots += points.length
          previews.push(snapshotInkDraft({ points }).points)
        } else previews.push(points)
      }
    }
    return { points, previews, copiedPointSlots }
  }
  return {
    reference: () => run(false), candidate: () => run(true),
    verify(a, b) {
      assert.deepEqual(a.points, b.points)
      assert.deepEqual(a.previews, b.previews)
      assert.equal(inkStrokePath(a.points), inkStrokePath(b.points))
    },
  }
}

export function eraserWorkload(strokeCount = 100, mixed = false) {
  assert.ok(Number.isInteger(strokeCount) && strokeCount >= 1 && strokeCount <= 1000)
  const source = Object.freeze(Array.from({ length: strokeCount }, (_, i) => Object.freeze({
    id: 'synthetic-' + i, width: 5, space: 'workspace-v2',
    points: Object.freeze(Array.from({ length: 32 }, (_, j) => Object.freeze({
      x: 20 + j * 8,
      y: mixed && i === 0 ? 25 : 400 + (i % 20) * 12 + j % 3,
    }))),
  })))
  const sweeps = Array.from({ length: 12 }, (_, i) => ({
    start: { x: 20 + i * 19, y: 20 },
    end: { x: 20 + i * 19, y: 30 },
  }))
  function run(erase) {
    let strokes = source
    let changedSweeps = 0
    for (const { start, end } of sweeps) {
      const result = erase(strokes, start, end, { radius: 8, mode: 'resource' })
      if (result.changed) changedSweeps++
      else assert.equal(result.strokes, strokes)
      strokes = result.strokes
    }
    return { strokes, changedSweeps }
  }
  return {
    reference: () => run(eraseInkAlongSegment),
    candidate: () => run(createInkEraserGesture()),
    verify(a, b) {
      assert.deepEqual(a, b)
      if (mixed) assert.ok(b.changedSweeps > 0)
      else assert.equal(b.changedSweeps, 0)
    },
  }
}

export function rasterAcceptance() {
  return [
    ['ordinary_landscape', 800, 600, 800, 1],
    ['portrait_high_dpi', 612, 792, 1800, 2],
    ['tall_page', 50, 1000000, 2800, 2],
    ['wide_page', 1000000, 50, 2800, 2],
    ['square_high_dpi', 4000, 4000, 2800, 2],
  ].map(([name, width, height, cssWidth, dpr]) => {
    const scale = pdfRasterScale({ width, height }, cssWidth, dpr)
    const w = Math.max(1, Math.floor(width * scale))
    const h = Math.max(1, Math.floor(height * scale))
    assert.ok(w <= PDF_MAX_RASTER_WIDTH && h <= PDF_MAX_RASTER_HEIGHT && w * h <= PDF_MAX_RASTER_PIXELS)
    return { name, raster_width: w, raster_height: h, pixels: w * h, nominal_rgba_bytes: w * h * 4 }
  })
}

export function runtimeBenchmark() {
  const draft = draftWorkload()
  const a = draft.reference(), b = draft.candidate()
  draft.verify(a, b)
  const ink = {
    batches: 1200, preview_every_batches: 8, accepted_points: b.points.length,
    reference_copied_point_slots: a.copiedPointSlots,
    candidate_copied_point_slots: b.copiedPointSlots,
    ...paired(draft.reference, draft.candidate, draft.verify),
  }
  const eraser = []
  for (const count of [10, 100, 1000]) {
    for (const mixed of [false, true]) {
      const work = eraserWorkload(count, mixed)
      eraser.push({
        strokes: count, points_per_initial_stroke: 32, sweeps: 12,
        workload: mixed ? 'one_near_stroke' : 'all_distant',
        ...paired(work.reference, work.candidate, work.verify),
      })
    }
  }
  return {
    status: 'PASS_SYNTHETIC_KERNELS_ONLY',
    scope: 'Node synthetic JavaScript kernels; reference algorithms in same source, not prior build or browser FPS',
    node: process.version, platform: process.platform, architecture: process.arch,
    warmups_per_variant: WARMUPS, measured_runs_per_variant: REPEATS,
    timing_policy: 'nearest-rank; no elapsed-time pass/fail threshold; compare like environments',
    ink_draft: ink, eraser, raster: rasterAcceptance(),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.stdout.write(JSON.stringify(runtimeBenchmark(), null, 2) + '\n')
  } catch {
    // Do not dump large point arrays when a parity assertion fails.
    process.stderr.write('FAIL synthetic runtime acceptance; inspect kernel regression tests.\n')
    process.exitCode = 1
  }
}
