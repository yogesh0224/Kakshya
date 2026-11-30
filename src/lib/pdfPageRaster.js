// Pure raster planning + render lifecycle, independent of PDF.js imports.
// Limits apply to one backing canvas, not the whole browser/PDF worker.
export const PDF_MAX_RASTER_WIDTH = 2800
export const PDF_MAX_RASTER_HEIGHT = 4096
export const PDF_MAX_RASTER_PIXELS = 8000000

function positiveFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function pdfRasterScale(base, cssWidth, deviceScale = 1) {
  if (!positiveFinite(base?.width) || !positiveFinite(base?.height)) {
    throw new Error('Invalid PDF page geometry.')
  }
  const measuredWidth = Number(cssWidth)
  const measuredDpr = Number(deviceScale)
  const width = Math.max(1, positiveFinite(measuredWidth) ? measuredWidth : base.width)
  const dpr = positiveFinite(measuredDpr) ? Math.min(Math.max(measuredDpr, 1), 2) : 1
  const scale = Math.min(
    Math.min(width * dpr, PDF_MAX_RASTER_WIDTH) / base.width,
    PDF_MAX_RASTER_HEIGHT / base.height,
    Math.sqrt(PDF_MAX_RASTER_PIXELS / base.width / base.height),
  )
  if (!positiveFinite(scale)) throw new Error('Invalid PDF raster scale.')
  return scale
}

function rasterDimensions(viewport) {
  if (!positiveFinite(viewport?.width) || !positiveFinite(viewport?.height)) {
    throw new Error('Invalid PDF raster geometry.')
  }
  const width = Math.max(1, Math.floor(viewport.width))
  const height = Math.max(1, Math.floor(viewport.height))
  if (width > PDF_MAX_RASTER_WIDTH || height > PDF_MAX_RASTER_HEIGHT ||
      width * height > PDF_MAX_RASTER_PIXELS) {
    throw new Error('PDF canvas exceeds the raster budget.')
  }
  return { width, height }
}

/**
 * The caller owns a render generation, and serializes any already-started
 * PDF.js RenderTask on the same canvas. getPage() itself is asynchronous;
 * check generation again before touching the canvas or starting a task.
 * Return null for superseded work. Do not consume or alter document bytes.
 */
export async function renderPdfPageRaster(pdf, page, canvas, cssWidth, deviceScale = 1, onTask,
  isCurrent = () => true) {
  if (!isCurrent()) return null
  const pdfPage = await pdf.getPage(page)
  if (!isCurrent()) return null
  const base = pdfPage.getViewport({ scale: 1 })
  const viewport = pdfPage.getViewport({ scale: pdfRasterScale(base, cssWidth, deviceScale) })
  const { width, height } = rasterDimensions(viewport)
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('PDF canvas rendering is not supported by this browser.')
  const task = pdfPage.render({ canvasContext: context, viewport })
  onTask?.(task)
  await task.promise
  return isCurrent() ? { width, height } : null
}
