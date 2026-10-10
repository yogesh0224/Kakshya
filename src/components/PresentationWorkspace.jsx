import { useRef } from 'react'

function clamp(value, min, max) {
  return Math.min(Math.max(Number(value || 0), min), max)
}

export function presentationContentWidth(aspectRatio, kind = 'pdf') {
  const fallback =
    kind === 'slides' || kind === 'pptx'
      ? 16 / 9
      : kind === 'image'
        ? 4 / 3
        : 0.7727
  const ratio = Number(aspectRatio) > 0 ? Number(aspectRatio) : fallback
  const percent = clamp((86 * ratio) / (16 / 9), 36, 86)
  return percent.toFixed(2) + '%'
}

export function normalizePresentationViewport(viewport = {}) {
  return {
    zoom: clamp(viewport.zoom || 1, 0.75, 2.5),
    panX: clamp(viewport.panX || 0, -320, 320),
    panY: clamp(viewport.panY || 0, -320, 320),
  }
}

export function PresentationWorkspace({
  children,
  overlay = null,
  viewport = null,
  panEnabled = false,
  onViewportChange = null,
  onZoomChange = null,
  className = '',
  contentClassName = '',
  contentWidth = '86%',
  ariaLabel = 'Presentation workspace',
}) {
  const normalized = normalizePresentationViewport(viewport)
  const dragRef = useRef(null)

  function updateViewport(patch) {
    onViewportChange?.(
      normalizePresentationViewport({
        ...normalized,
        ...patch,
      }),
    )
  }

  function pointerDown(event) {
    if (!panEnabled || !onViewportChange) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: normalized.panX,
      panY: normalized.panY,
      width: Math.max(rect.width, 1),
      height: Math.max(rect.height, 1),
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    event.preventDefault()
  }

  function pointerMove(event) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !panEnabled) return

    const deltaX = ((event.clientX - drag.startX) / drag.width) * 1000
    const deltaY = ((event.clientY - drag.startY) / drag.height) * 1000
    updateViewport({
      panX: drag.panX + deltaX,
      panY: drag.panY + deltaY,
    })
  }

  function pointerUp(event) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    event.currentTarget.releasePointerCapture?.(event.pointerId)
  }

  function handleWheel(event) {
    if (!onZoomChange || !event.ctrlKey) return
    event.preventDefault()
    const direction = event.deltaY > 0 ? -0.1 : 0.1
    onZoomChange(clamp(normalized.zoom + direction, 0.75, 2.5))
  }

  const transform =
    'translate(' +
    normalized.panX / 10 +
    '%, ' +
    normalized.panY / 10 +
    '%) scale(' +
    normalized.zoom +
    ')'

  return (
    <div
      className={
        'relative mx-auto aspect-[16/9] w-full max-w-[1180px] overflow-hidden rounded-[10px] border border-[#CDD6E2] bg-[#EEF2F7] shadow-[0_18px_55px_rgba(16,24,40,0.16)] ' +
        className
      }
      aria-label={ariaLabel}
      onWheel={handleWheel}
      style={{
        backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(102,112,133,0.16) 1px, transparent 0)',
        backgroundSize: '20px 20px',
      }}
    >
      <div
        className="absolute inset-0 origin-center"
        style={{
          transform,
          transition: dragRef.current ? 'none' : 'transform 140ms ease-out',
        }}
      >
        <div className="absolute inset-0 flex items-center justify-center p-[3.5%]">
          <div
            className={'flex max-h-full items-center justify-center ' + contentClassName}
            style={{ width: contentWidth }}
          >
            {children}
          </div>
        </div>
        {overlay}
      </div>

      {panEnabled ? (
        <div
          className="absolute inset-0 z-40 cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
          aria-label="Pan presentation canvas"
          role="presentation"
        />
      ) : null}

      <div className="pointer-events-none absolute bottom-2 right-2 z-30 rounded-full bg-[#101828]/72 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur">
        {Math.round(normalized.zoom * 100)}%
      </div>
    </div>
  )
}

export default PresentationWorkspace
