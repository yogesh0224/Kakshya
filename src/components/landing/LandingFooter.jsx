import { Link } from 'react-router-dom'
import '../../styles/LandingFooter.css'
import { useRef, useLayoutEffect } from 'react'
import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut } from 'd3-ease'

import BrandMark from '../BrandMark'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const guestGroups = [
  [
    'Boards',
    ['Personal board', '/board'],
    ['Institution board', '/classroom'],
    ['For institutions', '/for-institutions'],
  ],
  [
    'Account',
    ['Sign in', '/auth/login'],
    ['Create account', '/auth/register'],
    ['Reset password', '/auth/forgot-password'],
  ],
]
function stroke(el, active) {
  const path = select(el).select('path')
  path
    .interrupt()
    .transition()
    .duration(reduced.matches ? 0 : active ? 350 : 155)
    .ease(easeCubicOut)
    .attr('opacity', active ? 1 : 0)
    .attr('stroke-dashoffset', active ? 0 : 1)
}
export default function LandingFooter({ signedIn, studentHref, studentLabel, children }) {
  const groups = signedIn
    ? [
        guestGroups[0],
        [
          'Account',
          ['Open workspace', '/app'],
          [studentLabel, studentHref],
          ['Settings', '/settings'],
        ],
      ]
    : guestGroups
  function toTop() {
    document.querySelector('#top .brand')?.focus({ preventScroll: true })
    window.scrollTo({ top: 0, behavior: reduced.matches ? 'instant' : 'smooth' })
  }

  const root = useRef()

  useLayoutEffect(() => {
    const area = select(root.current)
    const entry = area.selectAll('.arrive')
    const arrow = area.selectAll('.up path')
    function animate() {
      entry.interrupt().style('opacity', 1).style('transform', 'none')
      arrow.interrupt().attr('stroke-dashoffset', 0)
      if (reduced.matches) return
      entry
        .style('opacity', 0.12)
        .style('transform', 'translateY(9px)')
        .transition()
        .delay((d, i) => 55 * i)
        .duration(430)
        .ease(easeCubicOut)
        .style('opacity', 1)
        .style('transform', 'translateY(0px)')
      arrow
        .attr('stroke-dashoffset', 1)
        .transition()
        .delay((d, i) => 340 + i * 255)
        .duration(400)
        .ease(easeCubicOut)
        .attr('stroke-dashoffset', 0)
    }
    if (!window.IntersectionObserver) return
    const observer = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) animate()
      },
      { threshold: 0.1 },
    )
    observer.observe(root.current)
    reduced.addEventListener('change', animate)
    return () => {
      observer.disconnect()
      reduced.removeEventListener('change', animate)
      area.selectAll('*').interrupt()
    }
  }, [])
  return (
    <footer className="landing-footer" ref={root}>
      <div className="inner">
        <div className="links">
          <div className="identity arrive">
            <a
              href="#top"
              className="logo"
              onClick={(event) => {
                event.preventDefault()
                toTop()
              }}
            >
              <BrandMark />
            </a>
            {children}
          </div>
          {groups.map(([label, ...items]) => (
            <nav className="arrive" key={label} aria-label={label}>
              <h2>{label}</h2>
              {items.map(([text, url]) => (
                <Link
                  key={url}
                  to={url}
                  onPointerEnter={(e) => stroke(e.currentTarget, true)}
                  onPointerLeave={(e) =>
                    stroke(e.currentTarget, e.currentTarget.matches(':focus-visible'))
                  }
                  onFocus={(e) => stroke(e.currentTarget, true)}
                  onBlur={(e) => stroke(e.currentTarget, false)}
                >
                  {text}
                  <svg viewBox="0 0 100 7" preserveAspectRatio="none" aria-hidden="true">
                    <path
                      d="M1 5 Q43 0 99 3.5"
                      strokeDasharray="1"
                      strokeDashoffset="1"
                      opacity="0"
                      pathLength="1"
                    />
                  </svg>
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <div className="base arrive">
          <small>© {new Date().getFullYear()} Kakshya</small>
          <button className="up" onClick={toTop}>
            Back to top
            <svg viewBox="0 0 34 38" aria-hidden="true">
              <path pathLength="1" strokeDasharray="1" d="M3 33 Q26 30 21 5" />
              <path pathLength="1" strokeDasharray="1" d="M11 17 Q18 9 21 4 L31 15" />
            </svg>
          </button>
        </div>
      </div>
    </footer>
  )
}
