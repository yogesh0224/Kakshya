import { useState, useLayoutEffect } from 'react'
import { select } from 'd3-selection'
import 'd3-transition'
import { easeCubicOut, easeQuadInOut } from 'd3-ease'

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true)
  useLayoutEffect(() => {
    const root = document.documentElement
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(preference.matches || root.dataset.reducedMotion === 'true')
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['data-reduced-motion'] })
    preference.addEventListener('change', sync)
    return () => {
      preference.removeEventListener('change', sync)
      observer.disconnect()
    }
  }, [])
  return reduced
}

// Normalized pathLength avoids DOM measurement while the board is hidden.
export function traceLesson(group) {
  const root = select(group)
  const diagonal = root.select('.diagonal')
  const equation = root.select('.eq')
  const underline = root.select('.ink-underline')
  diagonal
    .attr('stroke-dashoffset', 1)
    .transition()
    .duration(810)
    .ease(easeQuadInOut)
    .attr('stroke-dashoffset', 0)
  const reveal = (t) => 'inset(-40% ' + (100 - 110 * t) + '% -40% -10%)'
  equation
    .style('clip-path', reveal(0))
    .transition()
    .delay(635)
    .duration(700)
    .ease(easeQuadInOut)
    .styleTween('clip-path', () => reveal)
  underline
    .attr('stroke-dashoffset', 1)
    .transition()
    .delay(1290)
    .duration(270)
    .ease(easeCubicOut)
    .attr('stroke-dashoffset', 0)
  return () => {
    diagonal.interrupt().attr('stroke-dashoffset', null)
    underline.interrupt().attr('stroke-dashoffset', null)
    equation.interrupt().style('clip-path', null)
  }
}

export function enterReader(dialog, board) {
  const reader = select(dialog)
  const bars = reader.selectAll('.reader-head,.reader-foot')
  const start = board?.getBoundingClientRect()
  if (start && start.bottom > 0 && start.top < window.innerHeight) {
    const end = dialog.querySelector('.reader-canvas').getBoundingClientRect()
    const dx = start.left + start.width / 2 - end.left - end.width / 2
    const dy = start.top + start.height / 2 - end.top - end.height / 2
    const scale = Math.min(1.3, start.width / end.width)
    const place = (t) =>
      `translate(${dx * (1 - t)}px, ${dy * (1 - t)}px) scale(${1 + (scale - 1) * (1 - t)})`
    reader
      .style('transform', place(0))
      .transition()
      .duration(400)
      .ease(easeCubicOut)
      .styleTween('transform', () => place)
    bars
      .style('opacity', 0)
      .transition()
      .delay(100)
      .duration(235)
      .ease(easeCubicOut)
      .style('opacity', 1)
  } else {
    reader
      .style('opacity', 0.1)
      .style('transform', 'translateY(9px)')
      .transition()
      .duration(215)
      .ease(easeCubicOut)
      .style('opacity', 1)
      .style('transform', 'translateY(0px)')
  }
  return () => {
    reader.interrupt().style('transform', null).style('opacity', null)
    bars.interrupt().style('opacity', null)
  }
}

// Keep the current frame while a demo is offscreen or the tab is hidden.
export function useDemoVisibility(ref) {
  const [visible, setVisible] = useState(false)
  useLayoutEffect(() => {
    let onscreen = !window.IntersectionObserver
    function sync() {
      setVisible(onscreen && !document.hidden)
    }
    const observer =
      window.IntersectionObserver &&
      new IntersectionObserver(([entry]) => {
        onscreen = entry.isIntersecting
        sync()
      })
    observer?.observe(ref.current)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [ref])
  return visible
}

// A focused board stays mounted so the teacher's ink and tool selection survive.
export function useBoardFocus(ref, full, expand) {
  useLayoutEffect(() => {
    if (!full) return
    const board = ref.current
    const hidden = []
    for (
      let node = board;
      node.parentElement && node !== document.body;
      node = node.parentElement
    ) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && !sibling.inert && sibling instanceof HTMLElement) {
          sibling.inert = true
          hidden.push(sibling)
        }
      }
    }
    const exit = board.querySelector('.board-fullscreen-direct')
    exit?.focus({ preventScroll: true })
    function escape(event) {
      if (event.key === 'Escape') expand(false)
    }
    document.addEventListener('keydown', escape)
    return () => {
      hidden.forEach((node) => {
        node.inert = false
      })
      document.removeEventListener('keydown', escape)
      if (board.isConnected)
        board.querySelector('.board-fullscreen-direct')?.focus({ preventScroll: true })
    }
  }, [full, ref, expand])
}
