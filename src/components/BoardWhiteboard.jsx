import { confirmAction } from '../lib/feedback.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Eraser, PenLine, RotateCcw, Trash2 } from 'lucide-react'

// Ephemeral ink only. No uploads, persistence, teacher tokens or file access.
// A new teaching turn remounts this component and starts with a clean board.
export default function BoardWhiteboard() {
  const canvasRef = useRef(null)
  const strokesRef = useRef([])
  const pointerRef = useRef(null)
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState('#155EEF')
  const [strokes, setStrokes] = useState(0)

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const ratio = Math.min(window.devicePixelRatio || 1, 3)
    const nextWidth = Math.max(1, Math.round(width * ratio))
    const nextHeight = Math.max(1, Math.round(height * ratio))
    if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
      canvas.width = nextWidth
      canvas.height = nextHeight
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    for (const stroke of strokesRef.current) {
      const { points } = stroke
      if (!points.length) continue
      ctx.beginPath()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = stroke.erase ? 24 : 3
      ctx.strokeStyle = stroke.erase ? '#ffffff' : stroke.color
      const first = points[0]
      ctx.moveTo(first.x * width, first.y * height)
      if (points.length === 1) {
        ctx.lineTo(first.x * width + 0.01, first.y * height + 0.01)
      } else {
        for (const point of points.slice(1)) ctx.lineTo(point.x * width, point.y * height)
      }
      ctx.stroke()
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const observer = new ResizeObserver(redraw)
    observer.observe(canvas)
    redraw()
    return () => observer.disconnect()
  }, [redraw])

  const pointFrom = (event) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / Math.max(1, rect.height))),
    }
  }

  const beginStroke = (event) => {
    if (pointerRef.current || (event.pointerType === 'mouse' && event.button !== 0)) return
    event.preventDefault()
    const stroke = { erase: tool === 'eraser', color, points: [pointFrom(event)] }
    strokesRef.current.push(stroke)
    pointerRef.current = { id: event.pointerId, stroke }
    event.currentTarget.setPointerCapture(event.pointerId)
    redraw()
    setStrokes(strokesRef.current.length)
  }
  const extendStroke = (event) => {
    if (pointerRef.current?.id !== event.pointerId) return
    event.preventDefault()
    const stroke = pointerRef.current.stroke
    const previous = stroke.points[stroke.points.length - 1]
    const next = pointFrom(event)
    stroke.points.push(next)
    // Incrementally draw only the new segment; repainting all earlier
    // strokes on every pointer event becomes very slow during long lessons.
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx) return
    ctx.beginPath()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = stroke.erase ? 24 : 3
    ctx.strokeStyle = stroke.erase ? '#ffffff' : stroke.color
    ctx.moveTo(previous.x * canvas.clientWidth, previous.y * canvas.clientHeight)
    ctx.lineTo(next.x * canvas.clientWidth, next.y * canvas.clientHeight)
    ctx.stroke()
  }
  const endStroke = (event) => {
    if (pointerRef.current?.id !== event.pointerId) return
    pointerRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }
  const undo = () => {
    if (pointerRef.current || !strokesRef.current.length) return
    strokesRef.current.pop()
    setStrokes(strokesRef.current.length)
    redraw()
  }
  const clear = async () => {
    if (pointerRef.current || !strokesRef.current.length) return
    if (!await confirmAction('Clear all ink from this board? This cannot be undone.')) return
    strokesRef.current = []
    setStrokes(0)
    redraw()
  }

  const control = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 text-[14px] font-semibold transition-colors'
  return <section aria-label="Teaching whiteboard" className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-[#F8FAFE] px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={tool === 'pen'} onClick={() => setTool('pen')}
          className={control + (tool === 'pen' ? ' border-brand bg-brand-soft text-brand' : ' border-line bg-white text-ink')}>
          <PenLine size={17}/> Pen
        </button>
        <button type="button" aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')}
          className={control + (tool === 'eraser' ? ' border-brand bg-brand-soft text-brand' : ' border-line bg-white text-ink')}>
          <Eraser size={17}/> Eraser
        </button>
        <fieldset className="ml-1 flex items-center gap-2" disabled={tool === 'eraser'}>
          <legend className="sr-only">Pen color</legend>
          {[
            ['#155EEF', 'Blue'], ['#14243D', 'Black'], ['#D04438', 'Red'],
          ].map(([value, label]) => <button key={value} type="button" title={label}
            aria-label={label + ' pen'} aria-pressed={tool === 'pen' && color === value}
            onClick={() => { setColor(value); setTool('pen') }}
            className={'focus-ring h-10 w-10 rounded-full border-4 border-white shadow-sm ' +
              (tool === 'pen' && color === value ? 'ring-2 ring-brand' : 'ring-1 ring-line')}
            style={{ backgroundColor: value }}/>)}
        </fieldset>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={undo} disabled={!strokes}
          className={control + ' border-line bg-white text-ink disabled:opacity-40'}>
          <RotateCcw size={17}/> Undo
        </button>
        <button type="button" onClick={clear} disabled={!strokes}
          className={control + ' border-line bg-white text-ink disabled:opacity-40'}>
          <Trash2 size={17}/> Clear
        </button>
      </div>
    </div>
    <canvas ref={canvasRef} onPointerDown={beginStroke} onPointerMove={extendStroke}
      onPointerUp={endStroke} onPointerCancel={endStroke}
      className="block h-[min(58vh,560px)] min-h-[320px] w-full cursor-crosshair touch-none bg-white"
      aria-label="Board-local whiteboard. Draw with touch or mouse."/>
    <p className="border-t border-line px-4 py-2 text-[12px] text-muted">
      Board-only ink. It is not saved and is cleared when the teacher changes or the board reloads.
    </p>
  </section>
}
