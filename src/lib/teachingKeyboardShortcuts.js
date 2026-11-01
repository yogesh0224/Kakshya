// Keep classroom keyboard behavior predictable and testable without a DOM.
// Never capture typing, system shortcuts, or keys in another open dialog.
export const TEACHING_SHORTCUT_GUIDE = [
  { keys: '← / →', label: 'Previous / next slide, page, or whiteboard sheet' },
  { keys: '1 / 2 / 3 / 4 / 5', label: 'Pointer / pan / pen / highlighter / eraser (pan on resources)' },
  { keys: 'P / B', label: 'Present / whiteboard' },
  { keys: 'M', label: 'Show or hide materials' },
  { keys: 'F / Shift+F', label: 'Fit full page / fit document width' },
  { keys: 'Ctrl/Cmd + Z', label: 'Undo an annotation' },
  { keys: 'Ctrl/Cmd + Shift + Z', label: 'Redo an annotation' },
  { keys: '?', label: 'Show shortcuts' },
  { keys: 'Esc', label: 'Close shortcut help' },
]

export function resolveTeachingShortcut(event, { helpOpen = false, mode = 'resource', imageReading = false } = {}) {
  if (!event || event.defaultPrevented || event.isComposing) return null
  const key = event.key || ''
  // Holding a tool key must not repeatedly toggle modes or open dialogs.
  // Holding arrows is intentionally allowed for page/sheet navigation.
  if (event.repeat && !['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown'].includes(key)) return null
  const command = Boolean(event.ctrlKey || event.metaKey)
  const shift = Boolean(event.shiftKey)
  if (helpOpen) {
    return key === 'Escape' && !command && !event.altKey ? 'close-help' : null
  }

  // HTML inputs and editable widgets own their keyboard interactions.
  // Ordinary dialogs also own their keys. The floating pen style popover is
  // different: 1–5 intentionally switch teaching tools, even while it is
  // open, and all other classroom shortcuts remain blocked there.
  const target = event.target
  const inTeachingPopover = Boolean(target?.closest?.('[data-teaching-popover]'))
  if (target?.isContentEditable || target?.closest?.(
    'input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"]',
  )) return null
  if (target?.closest?.('[role="dialog"]') && !inTeachingPopover) return null
  if (inTeachingPopover && !['1', '2', '3', '4', '5'].includes(key)) return null

  if (event.altKey) return null
  const letter = key.toLowerCase()

  if (command) {
    if (letter === 'z') return shift ? 'redo' : 'undo'
    return null
  }

  if (key === '?') return 'open-help'
  if (shift && letter === 'f') {
    return mode === 'resource' && !imageReading ? 'fit-width' : null
  }
  // Do not hijack Shift+arrow selection or other modified navigation.
  if (shift) return null
  if (key === 'ArrowRight' || key === 'PageDown') {
    return imageReading ? null : 'next'
  }
  if (key === 'ArrowLeft' || key === 'PageUp') {
    return imageReading ? null : 'previous'
  }

  if (letter === 'p') return 'present'
  if (letter === 'b') return 'whiteboard'
  if (letter === 'm') return 'materials'
  if (letter === 'f') return mode === 'resource' && !imageReading ? 'fit' : null
  if (imageReading) return null
  if (key === '1') return 'pointer'
  if (key === '2') return mode === 'resource' ? 'pan' : null
  if (key === '3') return 'pen'
  if (key === '4') return 'highlight'
  if (key === '5') return 'eraser'
  return null
}
