import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Popovers float above the teaching stage rather than consuming canvas space.
export function useTeachingPopover({ width = 300, align = 'start' } = {}) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 12, left: 12 })
  const triggerRef = useRef(null)
  const panelRef = useRef(null)

  function close(restoreFocus = false) {
    setOpen(false)
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus())
  }

  useLayoutEffect(() => {
    if (!open) return undefined
    function reposition() {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const w = Math.min(width, window.innerWidth - 24)
      const h = panelRef.current?.offsetHeight || 200
      const left = Math.max(12, Math.min(align === 'end' ? rect.right - w : rect.left, window.innerWidth - w - 12))
      const below = rect.bottom + 8
      const top = below + h < window.innerHeight - 12 || rect.top < h + 24
        ? Math.max(12, Math.min(below, window.innerHeight - h - 12))
        : Math.max(12, rect.top - h - 8)
      setPosition((prev) => prev.left === left && prev.top === top ? prev : { left, top })
    }
    reposition()
    window.addEventListener('resize', reposition)
    document.addEventListener('scroll', reposition, true)
    document.addEventListener('fullscreenchange', reposition)
    return () => {
      window.removeEventListener('resize', reposition)
      document.removeEventListener('scroll', reposition, true)
      document.removeEventListener('fullscreenchange', reposition)
    }
  }, [open, width, align])

  useEffect(() => {
    if (!open) return undefined
    function outside(event) {
      if (!triggerRef.current?.contains(event.target) && !panelRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    function escape(event) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close(true)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    const frame = requestAnimationFrame(() => {
      panelRef.current?.querySelector('[data-popover-first]')?.focus()
    })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])

  return { open, setOpen, close, width, position, triggerRef, panelRef }
}

export function TeachingPopoverPanel({ popover, children, label, id }) {
  if (!popover.open) return null
  return createPortal(
    <div ref={popover.panelRef} id={id} role="dialog" aria-modal={false} aria-label={label}
      data-teaching-popover
      onKeyDownCapture={(event) => {
        // Keep arrows for range controls and protect editing, but number keys
        // are teacher tool shortcuts (3=pen, 4=highlighter, etc.). Allow them
        // to reach the classroom's existing global shortcut handler so users
        // can switch tools directly from an open style popover.
        if (!['Escape', 'Tab', '1', '2', '3', '4', '5'].includes(event.key)) event.stopPropagation()
      }}
      onBlur={(event) => {
        const target = event.relatedTarget
        if (target && !popover.panelRef.current?.contains(target) &&
            !popover.triggerRef.current?.contains(target)) popover.setOpen(false)
      }}
      className="fixed z-[120] max-h-[min(70vh,440px)] overflow-y-auto rounded-[14px] border border-[#DDE4EE] bg-white p-3 shadow-[0_18px_46px_rgba(16,24,40,0.20)]"
      style={{ left: popover.position.left, top: popover.position.top,
        width: 'min(' + popover.width + 'px, calc(100vw - 24px))' }}
    >
      {children}
    </div>,
    // Browsers render only document.fullscreenElement and its descendants
    // during fullscreen. A portal on body is invisible there, even when
    // the focus header's trigger remains visible.
    document.fullscreenElement || document.body,
  )
}
