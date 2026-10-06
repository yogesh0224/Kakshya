export function TeachingTraceOverlay({ strokes = [], className = '' }) {
  if (!strokes.length) return null

  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      className={'pointer-events-none absolute inset-0 h-full w-full ' + className}
      aria-hidden="true"
    >
      {strokes.map((stroke) => (
        <polyline
          key={stroke.id}
          points={(stroke.points || []).map((point) => point.x + ',' + point.y).join(' ')}
          fill="none"
          stroke={stroke.tool === 'highlight' ? '#F79009' : '#155EEF'}
          strokeWidth={stroke.tool === 'highlight' ? 12 : 3.25}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={stroke.tool === 'highlight' ? 0.26 : 0.9}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}

export function MemoryWhiteboard({ board, compact = false }) {
  return (
    <div className={'mx-auto w-full ' + (compact ? 'max-w-[780px]' : 'max-w-[940px]')}>
      <div className="overflow-hidden rounded-[13px] border border-[#DCE3EA] bg-white shadow-[0_12px_34px_rgba(16,24,40,0.08)]">
        <div className="flex min-h-11 items-center justify-between gap-3 border-b border-[#E9EDF2] bg-[#FCFDFE] px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="h-2 w-2 shrink-0 rounded-full bg-secondary" />
            <span className="truncate ui-label font-semibold text-[#34415B]">
              {board?.name || 'Whiteboard'}
            </span>
          </div>
          <span className="shrink-0 ui-meta text-muted">From this class</span>
        </div>

        <div
          className="relative aspect-video w-full overflow-hidden bg-[#FEFFFF]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(226,232,240,.62) 1px, transparent 1px), linear-gradient(90deg, rgba(226,232,240,.62) 1px, transparent 1px)',
            backgroundSize: compact ? '24px 24px' : '28px 28px',
          }}
        >
          <TeachingTraceOverlay strokes={board?.strokes || []} />
        </div>
      </div>

      <p className="mt-2 px-1 ui-meta text-muted">
        Preserved board work from the teacher’s explanation on this class day.
      </p>
    </div>
  )
}
