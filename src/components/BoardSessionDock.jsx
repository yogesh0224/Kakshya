import { AlertTriangle, Maximize2, Minimize2, NotebookTabs } from 'lucide-react'

// Both lesson types own their session and save logic. Only the controls are shared.
export default function BoardSessionDock({
  materialsPicker, mode, disabled, onWhiteboard, setDockTarget,
  presentOnly, elapsedLabel, saveIndicator, presentationFocus,
  focusExitButtonRef, focusEnterButtonRef, exitPresentationFocus, enterPresentationFocus,
  canFinish, onFinish, finishLabel,
}) {
  return (
    <nav aria-label="Classroom board controls" className="board-session-dock shrink-0 border-t border-line bg-white px-3 py-1.5">
      <div className="board-session-navigation flex min-w-0 items-center gap-1">
        {materialsPicker}
        <button type="button" className="board-nav-button" disabled={disabled} aria-label="Whiteboard" title="Whiteboard" aria-pressed={mode === 'whiteboard'} onClick={onWhiteboard}><NotebookTabs size={20}/><span>Whiteboard</span></button>
      </div>
      <div className="board-drawing-controls min-w-0" ref={setDockTarget}/>
      <div className="board-session-actions flex shrink-0 items-center gap-1">
        {presentOnly && <span role="status" aria-label="Present only · not saved to Class Memory" title="Present only · not saved to Class Memory" className="board-present-only text-attention"><AlertTriangle size={17}/><span>Present only</span></span>}
        <span className="board-save-status" title={elapsedLabel}>{saveIndicator}</span>

        {presentationFocus ? <button type="button" className="board-nav-button board-fullscreen-direct" ref={focusExitButtonRef} aria-label="Exit presentation focus" onClick={exitPresentationFocus}><Minimize2 size={20}/><span className="sr-only">Exit focus</span></button>
          : <button type="button" className="board-nav-button board-fullscreen-direct" aria-label="Enter presentation focus" ref={focusEnterButtonRef} onClick={enterPresentationFocus}><Maximize2 size={20}/><span className="sr-only">Full screen</span></button>}
        <button type="button" className="focus-ring min-h-12 rounded-lg bg-danger-strong px-3 text-sm font-semibold text-white disabled:opacity-40" disabled={!canFinish} onClick={onFinish} aria-label={finishLabel} title={finishLabel}>Finish</button>
      </div>
    </nav>
  )
}
