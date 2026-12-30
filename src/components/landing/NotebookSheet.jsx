import { useId } from 'react'
import { Lesson } from './BinarySearch'
import { Marks } from './LessonArt'
function Line({ d, t }) {
  return (
    <path
      fill="none"
      stroke="#124fd6"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      pathLength="1"
      strokeDasharray="1"
      data-line={t}
      data-span="630"
      d={d}
    />
  )
}
export default function NotebookSheet({ lesson, page, strokes }) {
  const { id, topic } = lesson
  const grid = useId()
  const indexing = id === 2
  return (
    <svg viewBox="0 0 800 420" role="img" aria-label={topic + (page ? ' whiteboard' : ' slides')}>
      {id === 0 ? (
        <>
          <Lesson page={page} />
          <Marks strokes={strokes} />
        </>
      ) : (
        <>
          {page ? (
            <>
              <defs>
                <pattern id={grid} width="29" height="29" patternUnits="userSpaceOnUse">
                  <path d="M29 0H0V29" fill="none" stroke="#cad9f6" />
                </pattern>
              </defs>
              <rect width="800" height="420" fill={`url(#${grid})`} />
              <text x="52" y="76" className="ink" data-write="190">
                {indexing ? 'Where is the first value?' : 'How many comparisons?'}
              </text>
            </>
          ) : (
            <>
              <text x="52" y="52" fontSize="17" fontWeight="800" fill="#1957d9" letterSpacing="2">
                COMPUTER SCIENCE　 /　 11
              </text>
              <text x="50" y="118" fontSize="55" fontWeight="800" letterSpacing="-2">
                {topic}
              </text>
              <text x="52" y="165" fontSize="28" fill="#47546a">
                {indexing ? 'Find the value at index 2.' : 'Find 42, starting from the left.'}
              </text>
            </>
          )}
          <g transform={'translate(0 ' + (page ? 145 : 205) + ')'}>
            {[4, 9, 12, 18, 27, 42, 56].map((n, i) => (
              <g key={n} transform={'translate(' + (52 + i * 100) + ' 0)'}>
                <rect
                  width="90"
                  height="74"
                  rx="7"
                  fill={page ? 'white' : '#e7eefd'}
                  stroke={page ? '#b1c9f3' : 'none'}
                />
                <text x="45" y="49" textAnchor="middle" fontSize="33" fontWeight="700">
                  {n}
                </text>
                {indexing ? (
                  <text
                    x="45"
                    y={page ? -13 : 107}
                    fontSize="29"
                    textAnchor="middle"
                    className="ink index"
                    data-write={650 + i * 260}
                  >
                    {i}
                  </text>
                ) : (
                  i < 6 && <Line d="M12 82Q38 78 80 81" t={520 + i * 400} />
                )}
              </g>
            ))}
            <g transform={'translate(' + (indexing ? (page ? 52 : 252) : 552) + ' 0)'}>
              <Line t={indexing ? 1760 : 3020} d="M8 3C-29 74 43 114 90 66S51 -39 6 9" />
            </g>
          </g>
          <text className="ink" x="170" y={page ? 321 : 374} data-write="3630">
            {indexing
              ? page
                ? 'values[0] = 4'
                : 'values[2] = 12'
              : page
                ? '6 comparisons to find 42'
                : 'Stop at the first match'}
          </text>
        </>
      )}
    </svg>
  )
}
