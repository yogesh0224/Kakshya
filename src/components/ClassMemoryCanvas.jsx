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
    <div className={
      'mx-auto w-full rounded-[12px] border border-[#DFE5EC] bg-[#F7F9FC] p-2.5 shadow-[0_8px_24px_rgba(16,24,40,0.06)] sm:p-3 ' +
      (compact ? 'max-w-[760px]' : 'max-w-[900px]')
    }>
      <div
        className="relative aspect-[16/9] w-full overflow-hidden rounded-[9px] border border-[#E5E9EF] bg-white"
        style={{
          backgroundImage:
            'linear-gradient(#EEF2F7 1px, transparent 1px), linear-gradient(90deg, #EEF2F7 1px, transparent 1px)',
          backgroundSize: compact ? '20px 20px' : '24px 24px',
        }}
      >
        <span className="absolute right-3 top-3 z-10 rounded-full border border-[#E7EBF0] bg-white/90 px-2.5 py-1 ui-meta font-medium text-muted shadow-sm backdrop-blur-sm">
          Preserved from class
        </span>
        <TeachingTraceOverlay strokes={board?.strokes || []} />
      </div>
    </div>
  )
}
