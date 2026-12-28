import { memo, useLayoutEffect, useRef } from 'react'
import { line, curveCatmullRom } from 'd3-shape'
import { traceLesson } from './lessonMotion'
import ridge from './ridge.svg'

export const problem =
  'A surveyor sights a peak 600 metres away horizontally at an angle of 30 degrees. Its height above the instrument is 600 times the tangent of 30 degrees.'

export function MountainLesson({ width, replay, reduced = true }) {
  const construction = useRef(null)
  useLayoutEffect(() => {
    if (!reduced) return traceLesson(construction.current)
  }, [reduced, replay])

  const position =
    width <= 520
      ? 'translate(513 6) rotate(-5)'
      : width <= 710
        ? 'translate(444 82) rotate(-5)'
        : 'translate(330 115) rotate(-6)'
  return (
    <>
      <image href={ridge} x="-700" y="0" width="2680" height="480" />
      <g className="math" ref={construction} aria-hidden="true">
        <g className="knockout" fill="none">
          <path d="M408 286L835 39V286H408" />
          <path d="M489 286A81 81 0 0 0 478.15 245.5M816 286V267H835" />
        </g>
        <g fill="none" className="construction">
          <path d="M408 286H835V39" strokeDasharray="10 9" />
          <path className="diagonal" d="M408 286L835 39" pathLength="1" strokeDasharray="1" />
          <path d="M489 286A81 81 0 0 0 478.15 245.5M816 286V267H835" />
        </g>
        <circle cx="835" cy="39" r="6" />
        <circle cx="408" cy="286" r="4" />
        <g className="writing">
          <text x="529" y="267">
            30°
          </text>
          <text x="638" y="325">
            600 m
          </text>
          <text x="895" y="172" transform="rotate(-6 895 172)">
            h = ?
          </text>
          <g transform={position}>
            <text className="eq">h = 600 × tan 30°</text>
            <path
              className="ink-underline construction"
              pathLength="1"
              strokeDasharray="1"
              d="M-119 13 Q-7 11 121 15"
              fill="none"
            />
          </g>
        </g>
      </g>
    </>
  )
}

export function TriangleLesson({ tangent }) {
  return (
    <g className="math">
      <path
        className="construction"
        fill="none"
        d={
          tangent
            ? 'M80 305H466V82.14Z M442 305V281H466 M152 305A72 72 0 0 0 142 269'
            : 'M110 305H450V50Z M426 305V281H450'
        }
      />
      <g className="writing">
        {tangent ? (
          <>
            <text x="182" y="280">
              30°
            </text>
            <text x="280" y="351">
              adjacent
            </text>
            <text x="544" y="252">
              opposite
            </text>
            <text x="749" y="180">
              tan 30° = 1 / √3
            </text>
          </>
        ) : (
          <>
            <text x="270" y="350">
              4
            </text>
            <text x="496" y="203">
              3
            </text>
            <text x="254" y="174">
              5
            </text>
            <text x="684" y="193">
              3² + 4² = 5²
            </text>
          </>
        )}
      </g>
    </g>
  )
}

const smooth = line().curve(curveCatmullRom.alpha(0.5))

// Keep finished paths stable while the active pointer adds samples.
const InkPath = memo(function InkPath({ stroke }) {
  const pen = stroke.tool === 'Pen'
  return (
    <path
      d={smooth(stroke.points)}
      fill="none"
      stroke={pen ? 'var(--marker)' : 'var(--caution)'}
      opacity={pen ? 1 : 0.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={stroke.weight}
    />
  )
})

export function Marks({ strokes }) {
  return (
    <g className="marks">
      {strokes.map((stroke) => (
        <InkPath key={stroke.id} stroke={stroke} />
      ))}
    </g>
  )
}
