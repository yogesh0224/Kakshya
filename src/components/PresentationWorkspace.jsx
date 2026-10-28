import { createContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  fitPresentationViewportToWidth,
  presentationWritingFrame,
  presentationWritingFrameFromSlideBounds,
  normalizePresentationViewport,
  panPresentationViewport,
  presentationContentWidth,
  presentationFitPageWidth,
  shouldCommitPanViewport,
} from '../lib/presentationViewport'

export { normalizePresentationViewport, presentationContentWidth, presentationFitPageWidth, fitPresentationViewportToWidth }

export const PresentationInkFrameContext = createContext(null)

// Ctrl + wheel zoom must stay within the same bounds as the toolbar.
// Clamp locally so the handler cannot throw on a wheel event.
function clamp(value, min, max) {
  return Math.min(Math.max(Number(value), min), max)
}

export function PresentationWorkspace({
  children,
  overlay = null,
  viewport = null,
  focusMode = false,
  panEnabled = false,
  onViewportChange = null,
  onZoomChange = null,
  className = '',
  contentClassName = '',
  contentWidth = '86%',
  pageWidth = null,
  savedWritingAspect = null,
  readerCrop = false,
  readerScale = null,
  readerBounds = null,
  readerMode = false,
  ariaLabel = 'Presentation workspace',
}) {
  const normalized = normalizePresentationViewport(viewport)
  const stageRef = useRef(null)
  const slideSlotRef = useRef(null)
  const slideFrameRef = useRef(null)
  const [stageBounds, setStageBounds] = useState(null)
  const [measuredInkFrame, setMeasuredInkFrame] = useState(null)
  const dragRef = useRef(null)
  const frameRef = useRef(null)
  const [panPreview, setPanPreview] = useState(null)
  const fillTeachingArea = Boolean(onViewportChange) && !readerMode && !savedWritingAspect

  // Preview panning at display refresh rate, but commit only when the
  // teacher releases the pointer. This avoids autosaving every drag sample.
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
  }, [])

  useLayoutEffect(() => {
    // Measure before the first paint of a newly resized/fullscreen desk:
    // no pen event should see the previous stage's geometry.
    // Saved Class Memory previews keep their original display geometry.
    // Only the active editable teacher stage fills the entire work area.
    if (!fillTeachingArea) return undefined
    const parent = stageRef.current?.parentElement
    if (!parent) return undefined

    const measure = () => {
      const rect = parent.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const next = { width: Math.floor(rect.width), height: Math.floor(rect.height) }
      setStageBounds((current) =>
        current?.width === next.width && current?.height === next.height ? current : next)
    }
    measure()
    // The toolbar, focus controls and actual browser fullscreen can all
    // change the available area without a window resize event.
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [fillTeachingArea])

  // SVG and material must share the *actual* slide box on both sides of a
  // browser/fullscreen resize. Use untransformed DOM layout dimensions:
  // getBoundingClientRect() is unsuitable here because pan/zoom change it.
  useLayoutEffect(() => {
    if (!fillTeachingArea) {
      setMeasuredInkFrame(null)
      return undefined
    }
    const slot = slideSlotRef.current
    const slide = slideFrameRef.current
    if (!slot || !slide) return undefined
    const measure = () => {
      const next = presentationWritingFrameFromSlideBounds(
        slot.clientWidth, slot.clientHeight,
        slide.offsetLeft, slide.offsetTop, slide.offsetWidth, slide.offsetHeight,
      )
      if (!next) return
      setMeasuredInkFrame((current) =>
        current?.width === next.width && current?.height === next.height &&
        current?.left === next.left && current?.top === next.top &&
        current?.slideWidth === next.slideWidth && current?.slideHeight === next.slideHeight
          ? current : next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(slot)
    observer.observe(slide)
    return () => observer.disconnect()
  }, [fillTeachingArea, stageBounds?.width, stageBounds?.height])

  useEffect(() => {
    if (panEnabled || !dragRef.current) return
    // Keyboard tool changes remove the pan overlay before a pointercancel
    // necessarily reaches it. Discard any unfinished local drag preview.
    dragRef.current = null
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    setPanPreview(null)
  }, [panEnabled])

  function updateViewport(patch) {
    onViewportChange?.(
      normalizePresentationViewport({
        ...normalized,
        ...(patch || {}),
      }),
    )
  }

  function getDragViewport(drag, event) {
    return panPresentationViewport(
      drag.initial,
      event.clientX - drag.startX,
      event.clientY - drag.startY,
      drag.width,
      drag.height,
    )
  }

  function pointerDown(event) {
    if (!panEnabled || !onViewportChange || dragRef.current) return
    // Ignore secondary fingers, pen-barrel clicks, and right mouse clicks.
    if (event.isPrimary === false || (event.button != null && event.button !== 0)) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: Math.max(rect.width, 1),
      height: Math.max(rect.height, 1),
      initial: normalized,
      latest: normalized,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    event.preventDefault()
  }

  function pointerMove(event) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    drag.latest = getDragViewport(drag, event)
    if (frameRef.current !== null) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null
      if (dragRef.current === drag) setPanPreview(drag.latest)
    })
  }

  function finishPan(event, cancelled = false) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const finalViewport = cancelled ? drag.initial : getDragViewport(drag, event)
    dragRef.current = null
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId)
    }
    // Only a completed drag can update teaching state. Cancellation (including
    // lost pointer capture) drops the local preview and restores the view.
    if (shouldCommitPanViewport(drag.initial, finalViewport, cancelled)) {
      onViewportChange?.(finalViewport)
    }
    setPanPreview(null)
  }

  function handleWheel(event) {
    if (!onZoomChange || !event.ctrlKey) return
    event.preventDefault()
    const direction = event.deltaY > 0 ? -0.1 : 0.1
    onZoomChange(clamp(normalized.zoom + direction, 0.75, 2.5))
  }

  const visibleViewport = panPreview || normalized
  // The layout geometry owns the slide size; the measured SVG geometry
  // owns ink placement. Keep these independent to avoid a resize feedback loop.
  const layoutFrame = stageBounds ? presentationWritingFrame(stageBounds.width, stageBounds.height) : null
  const writingFrame = savedWritingAspect
    ? presentationWritingFrame(savedWritingAspect * 1000, 1000)
    : fillTeachingArea && measuredInkFrame
      ? measuredInkFrame
      : layoutFrame
  const readerWindow = readerMode && readerBounds ? readerBounds : null
  const cropWidth = readerWindow ? readerWindow.xMax - readerWindow.xMin : 1000
  const cropHeight = readerWindow ? readerWindow.yMax - readerWindow.yMin : 1000
  const transform =
    'translate(' +
    visibleViewport.panX / 10 +
    '%, ' +
    visibleViewport.panY / 10 +
    '%) scale(' +
    (visibleViewport.zoom * (readerScale || (readerCrop ? 1.1 : 1))) +
    ')'

  return (
    <div
      ref={stageRef}
      className={
        'relative mx-auto w-full shrink-0 overflow-hidden ' +
        (readerMode
          ? 'bg-[#F8FAFC] '
          : 'rounded-[10px] border border-[#CDD6E2] bg-[#EEF2F7] shadow-[0_18px_55px_rgba(16,24,40,0.16)] ') +
        'max-w-none ' +
        className
      }
      aria-label={ariaLabel}
      onWheel={handleWheel}
      style={{
        ...(readerWindow ? { aspectRatio: String(readerWindow.aspectRatio) }
          : savedWritingAspect ? { aspectRatio: String(savedWritingAspect) }
          : !stageBounds ? { aspectRatio: '16 / 9' } : {}),
        ...(!readerMode && !savedWritingAspect && stageBounds
          ? { width: stageBounds.width + 'px', height: stageBounds.height + 'px' }
          : focusMode && !readerMode ? { width: '100%' } : {}),
        ...(readerMode ? {} : {
          backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(102,112,133,0.16) 1px, transparent 0)',
          backgroundSize: '20px 20px',
        }),
      }}
    >
      <div
        className="absolute inset-0 origin-center"
        style={{
          ...(readerWindow ? {
            left: (-readerWindow.xMin / cropWidth * 100) + '%',
            top: (-readerWindow.yMin / cropHeight * 100) + '%',
            right: 'auto',
            bottom: 'auto',
            width: (100000 / cropWidth) + '%',
            height: (100000 / cropHeight) + '%',
          } : {}),
          transform,
          transition: dragRef.current ? 'none' : 'transform 140ms ease-out',
        }}
      >
        <div ref={slideSlotRef}
          className={'absolute inset-0 flex justify-center p-0 ' +
            (fillTeachingArea ? 'items-start lg:items-center' : 'items-center')}>
          <div
            ref={slideFrameRef}
            data-presentation-slide-frame
            className="relative flex shrink-0 items-center justify-center"
            style={layoutFrame ? {
              width: (layoutFrame.slideWidth / layoutFrame.width * 100) + '%',
              height: (layoutFrame.slideHeight / layoutFrame.height * 100) + '%',
            } : { width: '100%', height: '100%' }}
          >
            <div
              className={'flex max-h-full items-center justify-center ' + contentClassName}
              style={{ width: pageWidth || contentWidth }}
            >
              {children}
            </div>
          </div>
        </div>
        <PresentationInkFrameContext.Provider value={writingFrame}>
          {overlay}
        </PresentationInkFrameContext.Provider>
      </div>

      {panEnabled ? (
        <div
          className="absolute inset-0 z-40 cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={finishPan}
          onPointerCancel={(event) => finishPan(event, true)}
          onLostPointerCapture={(event) => finishPan(event, true)}
          aria-label="Pan presentation canvas"
          role="presentation"
        />
      ) : null}

      {onViewportChange ? (
        <div className="absolute bottom-2 right-2 z-50 flex items-center gap-1 rounded-[9px] border border-[#D8E0EB] bg-white/95 p-1 shadow-[0_3px_14px_rgba(16,24,40,0.10)]">
          <span className="px-2 text-[11px] font-semibold tabular-nums text-[#344054]">
            {Math.round(visibleViewport.zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => onViewportChange(normalizePresentationViewport(null))}
            className="focus-ring rounded-[6px] px-2 py-1.5 text-[11px] font-semibold text-[#42516A] hover:bg-[#EEF3FA]"
            title="Show the entire page and reset pan"
          >
            Fit page
          </button>
          <button
            type="button"
            onClick={() => onViewportChange(fitPresentationViewportToWidth(contentWidth))}
            className="focus-ring rounded-[6px] px-2 py-1.5 text-[11px] font-semibold text-[#42516A] hover:bg-[#EEF3FA]"
            title="Enlarge this document to fit its width. Select the hand tool to drag around."
          >
            Fit width
          </button>
        </div>
      ) : (
        <div className="pointer-events-none absolute bottom-2 right-2 z-30 rounded-full bg-[#101828]/72 px-2 py-1 text-[10px] font-semibold text-white">
          {Math.round(visibleViewport.zoom * 100)}%
        </div>
      )}
    </div>
  )
}

export default PresentationWorkspace
