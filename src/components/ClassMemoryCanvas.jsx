import { memo, useEffect, useState } from 'react'
import { Maximize2, Minimize2, Minus, Plus } from 'lucide-react'
import { createPortal } from 'react-dom'
import { annotationStrokeStyle } from '../lib/annotationStyles'
import { inkStrokePath } from '../lib/inkStroke'
import { whiteboardBackgroundStyle } from '../lib/whiteboardBackground'

// Rendering only; no resource requests, auth or mutable teaching callbacks.
export const TeachingTraceOverlay = memo(function TeachingTraceOverlay({ strokes = [], className = '', viewBox = '0 0 1000 1000' }) {
  if (!strokes.length) return null

  return (
    <svg
      viewBox={viewBox}
      preserveAspectRatio="none"
      className={'pointer-events-none absolute inset-0 h-full w-full ' + className}
      aria-hidden="true"
    >
      {strokes.map((stroke) => {
        const style = annotationStrokeStyle(stroke)
        return (
          <path
            key={stroke.id}
            d={inkStrokePath(stroke.points, stroke.space)}
            fill="none"
            stroke={style.color}
            strokeWidth={style.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={style.opacity}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </svg>
  )
})

function BoardFrame({ board, compact, zoom, setZoom, focused, setFocused }) {
  const zoomLabel = Math.round(zoom * 100) + '%'

  return (
    <div className={'mx-auto w-full ' + (compact ? 'max-w-[780px]' : focused ? 'max-w-[1180px]' : 'max-w-[940px]')}>
      <div className="overflow-hidden rounded-[13px] border border-[#DCE3EA] bg-white shadow-[0_12px_34px_rgba(16,24,40,0.08)]">
        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-[#E9EDF2] bg-[#FCFDFE] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-secondary" />
            <span className="truncate ui-label font-semibold text-[#34415B]">
              {board?.name || 'Whiteboard'}
            </span>
            <span className="hidden ui-meta text-muted sm:inline">· From class</span>
          </div>

          {!compact ? (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setZoom((value) => Math.max(0.75, Number((value - 0.25).toFixed(2))))}
                disabled={zoom <= 0.75}
                aria-label="Zoom out"
                className="ui-icon-button focus-ring rounded-[7px] text-[#526077] hover:bg-subtle disabled:opacity-35"
              >
                <Minus size={14} strokeWidth={1.8} />
              </button>

              <button
                type="button"
                onClick={() => setZoom(1)}
                className="focus-ring min-w-[54px] rounded-[7px] px-2 py-1.5 ui-meta font-semibold text-[#526077] hover:bg-subtle"
                aria-label="Fit whiteboard"
              >
                {zoom === 1 ? 'Fit' : zoomLabel}
              </button>

              <button
                type="button"
                onClick={() => setZoom((value) => Math.min(1.75, Number((value + 0.25).toFixed(2))))}
                disabled={zoom >= 1.75}
                aria-label="Zoom in"
                className="ui-icon-button focus-ring rounded-[7px] text-[#526077] hover:bg-subtle disabled:opacity-35"
              >
                <Plus size={14} strokeWidth={1.8} />
              </button>

              <span className="mx-1 h-5 w-px bg-line" />

              <button
                type="button"
                onClick={() => setFocused(!focused)}
                aria-label={focused ? 'Exit board focus mode' : 'Open board focus mode'}
                className="ui-icon-button focus-ring rounded-[7px] text-[#526077] hover:bg-subtle"
              >
                {focused ? <Minimize2 size={14.5} strokeWidth={1.8} /> : <Maximize2 size={14.5} strokeWidth={1.8} />}
              </button>
            </div>
          ) : (
            <span className="shrink-0 ui-meta text-muted">From class</span>
          )}
        </div>

        <div className="overflow-auto bg-[#F7F9FC]">
          <div
            className="mx-auto min-w-full transition-[width] duration-200"
            style={{ width: compact ? '100%' : zoom * 100 + '%' }}
          >
            <div
              className="relative aspect-video w-full overflow-hidden"
              style={whiteboardBackgroundStyle(board?.backgroundStyle || board?.background_style)}
            >
              <TeachingTraceOverlay strokes={board?.strokes || []} />
            </div>
          </div>
        </div>
      </div>

      {!focused ? (
        <p className="mt-2 px-1 ui-meta text-muted">
          Preserved board work from the teacher’s explanation on this class day.
        </p>
      ) : null}
    </div>
  )
}

export function MemoryWhiteboard({ board, compact = false }) {
  const [zoom, setZoom] = useState(1)
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (!focused) return undefined

    function onKeyDown(event) {
      if (event.key === 'Escape') setFocused(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [focused])

  if (focused && !compact && typeof document !== 'undefined') {
    return createPortal(
      <div
        className="fixed inset-0 z-[200] overflow-auto p-3 sm:p-6"
        style={{ backgroundColor: 'rgba(11, 18, 32, 0.96)' }}
      >
        <div className="mx-auto flex min-h-full max-w-[1280px] items-center">
          <BoardFrame
            board={board}
            compact={false}
            zoom={zoom}
            setZoom={setZoom}
            focused
            setFocused={setFocused}
          />
        </div>
      </div>,
      document.body,
    )
  }

  return (
    <BoardFrame
      board={board}
      compact={compact}
      zoom={zoom}
      setZoom={setZoom}
      focused={false}
      setFocused={setFocused}
    />
  )
}
