import { useId } from 'react'
function trace(d, start, duration = 620) {
  return (
    <path
      d={d}
      data-line={start}
      data-span={duration}
      pathLength="1"
      strokeDasharray="1"
      fill="none"
      stroke="#124fd6"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  )
}
export function Lesson({ page }) {
  const grid = useId()
  return (
    <g className="art">
      {!page ? (
        <>
          <text x="52" y="52" fontSize="17" fontWeight="800" fill="#1957d9" letterSpacing="2">
            COMPUTER SCIENCE　 /　 11
          </text>
          <text x="50" y="118" fontSize="55" fontWeight="800" letterSpacing="-2">
            Binary search
          </text>
          <text x="52" y="165" fontSize="28" fill="#47546a">
            Find 42 in a sorted array.
          </text>
        </>
      ) : (
        <>
          <defs>
            <pattern id={grid} width="29" height="29" patternUnits="userSpaceOnUse">
              <path d="M29 0H0V29" fill="none" stroke="#cad9f6" />
            </pattern>
          </defs>
          <rect width="800" height="420" fill={`url(#${grid})`} />
          <text className="ink" x="56" y="78" data-write="210">
            Which half contains 42?
          </text>
        </>
      )}
      {[4, 9, 12, 18, 27, 42, 56].map((n, i) => (
        <g key={n} transform={'translate(' + (52 + i * 100) + ',' + (page ? 125 : 205) + ')'}>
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
        </g>
      ))}
      {page ? (
        <>
          {trace('M348 121Q327 213 410 209T442 118Q374 106 347 127', 950)}
          <text className="ink" x="70" y="300" data-write="1580">
            42 &gt; 18
          </text>
          {trace('M246 286Q325 278 392 285M367 271L393 285L365 301', 2340)}
          <text className="ink" x="420" y="300" data-write="2900">
            Keep 27, 42, 56
          </text>
          {trace('M461 214L462 226L739 226L739 211', 3680)}
          {trace('M551 138C522 204 612 227 643 183S577 90 548 144', 4220)}
        </>
      ) : (
        <>
          {trace('M548 225C517 281 603 314 640 264C681 208 585 161 548 225L543 237', 590, 980)}
          <text className="ink" x="185" y="366" data-write="1550" transform="rotate(-3 210 366)">
            Search the right half
          </text>
          {trace('M570 346Q613 347 602 292M589 310L602 292L616 310', 2490)}
        </>
      )}
    </g>
  )
}
