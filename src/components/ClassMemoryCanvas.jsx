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
          strokeWidth={stroke.tool === 'highlight' ? 18 : 4}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={stroke.tool === 'highlight' ? 0.32 : 0.95}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}

export function MemoryWhiteboard({ board, compact = false }) {
  return (
    <div className="rounded-[12px] border border-[#DFE5EC] bg-[#F7F9FC] p-2.5 shadow-[0_8px_24px_rgba(16,24,40,0.06)] sm:p-3">
      <div
        className={
          'relative w-full overflow-hidden rounded-[9px] border border-[#E5E9EF] bg-white ' +
          (compact ? 'min-h-[240px]' : 'min-h-[430px]')
        }
        style={{
          backgroundImage:
            'linear-gradient(#EEF2F7 1px, transparent 1px), linear-gradient(90deg, #EEF2F7 1px, transparent 1px)',
          backgroundSize: compact ? '20px 20px' : '24px 24px',
        }}
      >
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between border-b border-[#EDF0F4] bg-white/92 px-3 py-2 backdrop-blur-sm">
          <span className="ui-meta font-semibold text-[#475467]">{board?.name || 'Whiteboard'}</span>
          <span className="ui-meta text-muted">Preserved from class</span>
        </div>

        <TeachingTraceOverlay strokes={board?.strokes || []} />
      </div>
    </div>
  )
}
