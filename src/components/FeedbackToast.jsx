import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'

// Keep one stack per top layer. Notifications leave with their owning view.
function Toast({ message, tone, onDismiss }) {
  const [slot, setSlot] = useState(null)
  const [phase, setPhase] = useState('open')
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const dismiss = useRef(onDismiss)
  dismiss.current = onDismiss

  useEffect(() => {
    const dialogs = document.querySelectorAll('dialog[open]')
    const host = dialogs[dialogs.length - 1] || document.fullscreenElement || document.body
    let stack = host.querySelector(':scope > .kk-toasts')
    if (!stack) {
      stack = document.createElement('div')
      stack.className = 'kk-toasts'
      host.append(stack)
    }
    const node = document.createElement('div')
    stack.append(node)
    setSlot(node)
    const clear = () => setPhase('closed')
    host.addEventListener('close', clear)
    window.addEventListener('kakshya:auth-changed', clear)
    return () => {
      window.removeEventListener('kakshya:auth-changed', clear)
      host.removeEventListener('close', clear)
      node.remove()
      if (!stack.childElementCount) stack.remove()
    }
  }, [])

  useEffect(() => {
    if (phase === 'closed') return
    if (phase === 'closing') {
      const id = setTimeout(() => {
        setPhase('closed')
        dismiss.current?.()
      }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150)
      return () => clearTimeout(id)
    }
    if (hovered || focused || tone === 'error') return
    const id = setTimeout(() => setPhase('closing'), 5000)
    return () => clearTimeout(id)
  }, [hovered, focused, phase, tone])

  if (!slot || phase === 'closed') return null
  const Icon = tone === 'error' ? CircleAlert : tone === 'success' ? CheckCircle2 : Info
  return createPortal(
    <div className="kk-toast" data-tone={tone} data-phase={phase}
      onClick={event => event.stopPropagation()}
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <Icon size={18} aria-hidden="true" />
      <span role={tone === 'error' ? 'alert' : 'status'} aria-atomic="true">{message}</span>
      <button type="button" aria-label="Dismiss notification" onClick={() => setPhase('closing')}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>, slot,
  )
}

export default function FeedbackToast({ message, tone = 'success', onDismiss }) {
  return message ? <Toast key={tone + ':' + message} message={message} tone={tone} onDismiss={onDismiss} /> : null
}
