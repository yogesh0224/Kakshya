// Shared, UI-independent viewport normalization.
// A new class has no saved viewport; API hydration also uses null for empty stages.
function boundedNumber(value, fallback, min, max) {
  if (value === null || value === undefined || value === '') return fallback
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(Math.max(number, min), max)
}

export function normalizePresentationViewport(viewport) {
  const value = viewport && typeof viewport === 'object' && !Array.isArray(viewport)
    ? viewport
    : {}

  return {
    zoom: boundedNumber(value.zoom || 1, 1, 0.75, 2.5),
    panX: boundedNumber(value.panX, 0, -320, 320),
    panY: boundedNumber(value.panY, 0, -320, 320),
  }
}
