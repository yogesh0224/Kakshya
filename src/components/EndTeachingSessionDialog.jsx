import { useEffect, useRef } from 'react'
// Isolated from annotation/write queues so end-of-class UI can be improved
// without altering ink serialization or teaching session recovery.
export default function EndTeachingSessionDialog({ board = false, open, elapsedLabel, resourcesUsed, participantCount, error, saving = false, progress = '', onCancel, onEnd }) {
  const cancelRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    cancelRef.current?.focus()
    return () => { if (previous?.isConnected) previous.focus() }
  }, [open])
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-[80] grid place-items-center bg-black/60 px-4">
      <div role="dialog" aria-modal="true" aria-labelledby="end-class-title"
        aria-describedby="end-class-description"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !saving) {
            event.preventDefault()
            onCancel()
          }
          if (event.key !== 'Tab') return
          const buttons = [...event.currentTarget.querySelectorAll('button:not([disabled])')]
          if (!buttons.length) return
          if (event.shiftKey && document.activeElement === buttons[0]) {
            event.preventDefault()
            buttons[buttons.length - 1].focus()
          } else if (!event.shiftKey && document.activeElement === buttons[buttons.length - 1]) {
            event.preventDefault()
            buttons[0].focus()
          }
        }}
        className="live-sheet-enter w-full max-w-[430px] rounded-[16px] border border-line bg-white p-6 shadow-[0_24px_70px_rgba(0,0,0,0.3)]">

        <h2 id="end-class-title" className="mt-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">Finish this teaching session?</h2>
        <p id="end-class-description" className="mt-2 text-sm leading-6 text-muted">
          Your handwriting and final view will be saved to Class Memory. {board ? "You can use your daily PIN to open another eligible lesson." : "If saving fails, you can retry without losing work."}
        </p>

        {saving && progress && <p role="status" className="mt-3 ui-label text-brand">{progress}</p>}
        {error ? (
          <p role="alert" className="mt-3 rounded-control border border-danger/20 bg-danger-soft px-3 py-2.5 text-[12px] font-medium text-danger">
            {error}
          </p>
        ) : null}

        {!board && elapsedLabel && <p className="mt-3 text-sm text-muted">Lesson duration <strong className="font-semibold text-ink tabular-nums">{elapsedLabel}</strong></p>}

        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_130px]">
          <button type="button" onClick={onEnd} disabled={saving}
            aria-busy={saving}
            className="focus-ring h-10 rounded-control bg-brand text-[13px] font-semibold text-white hover:bg-brand-strong disabled:cursor-wait disabled:opacity-60">
            {saving ? 'Saving lesson…' : board ? 'Save & close board' : 'Save, end & review'}
          </button>
          <button ref={cancelRef} type="button" disabled={saving} onClick={onCancel}
            className="focus-ring h-10 rounded-control border border-line text-[12px] font-semibold text-[#42516A] hover:bg-subtle disabled:opacity-50">
            Keep teaching
          </button>
        </div>
      </div>
    </div>
  )
}

