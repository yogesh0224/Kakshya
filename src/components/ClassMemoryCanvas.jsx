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
    <div
      className={
        'relative w-full overflow-hidden rounded-[10px] border border-line bg-white ' +
        (compact ? 'min-h-[220px]' : 'min-h-[420px]')
      }
      style={{
        backgroundImage:
          'linear-gradient(#eef2f7 1px, transparent 1px), linear-gradient(90deg, #eef2f7 1px, transparent 1px)',
        backgroundSize: compact ? '18px 18px' : '24px 24px',
      }}
    >
      <span className="absolute left-3 top-3 z-10 rounded-full bg-white/90 px-2.5 py-1 ui-meta font-semibold text-muted shadow-sm">
        {board?.name || 'Whiteboard'}
      </span>
      <TeachingTraceOverlay strokes={board?.strokes || []} />
    </div>
  )
}
