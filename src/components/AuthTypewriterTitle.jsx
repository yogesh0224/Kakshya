import { useEffect, useState } from 'react'

function prefersReducedMotion() {
  if (typeof window === 'undefined') return true
  return (
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.reducedMotion === 'true'
  )
}

function AuthTypewriterTitle({ text }) {
  const [visibleText, setVisibleText] = useState(() => (prefersReducedMotion() ? text : ''))
  const [typing, setTyping] = useState(() => !prefersReducedMotion())
  const [finished, setFinished] = useState(() => prefersReducedMotion())

  useEffect(() => {
    if (prefersReducedMotion()) {
      setVisibleText(text)
      setTyping(false)
      setFinished(true)
      return undefined
    }

    let index = 0
    let timer
    let finishTimer
    let cancelled = false

    setVisibleText('')
    setTyping(true)
    setFinished(false)

    const typeNext = () => {
      if (cancelled) return
      index += 1
      setVisibleText(text.slice(0, index))

      if (index >= text.length) {
        setTyping(false)
        finishTimer = window.setTimeout(() => {
          if (!cancelled) setFinished(true)
        }, 820)
        return
      }

      const current = text[index - 1]
      const delay = current === ' ' ? 22 : current === '?' || current === '!' ? 85 : 38
      timer = window.setTimeout(typeNext, delay)
    }

    timer = window.setTimeout(typeNext, 260)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.clearTimeout(finishTimer)
    }
  }, [text])

  return (
    <h1
      className="auth-title auth-typewriter-title text-[30px] font-semibold leading-[1.18] text-ink sm:text-[34px]"
      aria-label={text}
    >
      <span aria-hidden="true">{visibleText}</span>
      <span
        aria-hidden="true"
        className={
          'auth-typewriter-caret ' +
          (typing ? 'is-typing' : finished ? 'is-finished' : 'is-paused')
        }
      />
    </h1>
  )
}

export default AuthTypewriterTitle
