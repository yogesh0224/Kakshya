import { useId } from 'react'
import { Check, ChevronDown, FileText, Pencil, Presentation } from 'lucide-react'
import { TeachingPopoverPanel, useTeachingPopover } from './TeachingPopover'

// The same verified lesson surfaces appear in the regular desk and Focus mode.
export default function TeachingSurfaceSwitcher({
  resources = [], boards = [], mode, activeId, activeBoardId,
  onSelectResource, onSelectBoard, disabled = false, compact = false, touch = false,
  triggerRef = null,
  emptyResourceMessage = 'No materials selected. Open Materials to add one.',
}) {
  const popover = useTeachingPopover({ width: touch ? 380 : 278, align: compact && !touch ? 'end' : 'start' })
  const menuId = useId()
  const activeResource = resources.find((item) => String(item.id) === String(activeId))
  const activeBoard = boards.find((item) => String(item.id) === String(activeBoardId))
  // Focus mode already shows the active surface in the teaching toolbar.
  // Name the action instead of repeating long, clipped upload filenames.
  const title = compact
    ? 'Materials'
    : mode === 'whiteboard'
      ? activeBoard?.name || 'Whiteboard'
      : activeResource?.name || 'Choose material'

  function registerTrigger(node) {
    popover.triggerRef.current = node
    if (triggerRef) triggerRef.current = node
  }

  function chooseResource(id) {
    popover.close(true)
    onSelectResource?.(id)
  }
  function chooseBoard(id) {
    popover.close(true)
    onSelectBoard?.(id)
  }

  return (
    <>
      <button type="button" ref={registerTrigger} disabled={disabled}
        aria-label="Choose teaching material" aria-expanded={popover.open}
        aria-haspopup="dialog" aria-controls={menuId}
        title="Switch lesson material or whiteboard sheet"
        onClick={() => popover.setOpen((current) => !current)}
        className={'focus-ring inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-[8px] border font-semibold text-ink hover:bg-subtle disabled:opacity-50 ' +
          (touch ? 'board-material-trigger min-h-11 border-line bg-white text-[13px]' : compact ? 'h-9 max-w-[190px] border-line bg-white px-2.5 text-[12px]'
            : 'border-transparent px-1.5 py-1 text-[13px] hover:border-line')}
      >
        {mode === 'whiteboard' ? <Pencil size={14} className="shrink-0 text-brand" aria-hidden="true" />
          : <FileText size={14} className="shrink-0 text-brand" aria-hidden="true" />}
        <span className={touch ? "board-material-label whitespace-nowrap" : "min-w-0 truncate"}>{title}</span>
        <ChevronDown size={14} className="shrink-0 text-muted" aria-hidden="true" />
      </button>
      <TeachingPopoverPanel popover={popover} id={menuId} label="Choose teaching material or whiteboard">
        <p className="mb-2 px-1 text-[13px] font-semibold text-ink">Lesson materials</p>
        <div role="group" aria-label="Lesson materials" className="max-h-[min(42vh,360px)] space-y-1 overflow-y-auto">
          {resources.length ? resources.map((resource, index) => {
            const active = mode === 'resource' && String(activeId) === String(resource.id)
            return <button key={resource.id} type="button"
              data-popover-first={active || (!activeResource && index === 0) ? '' : undefined} aria-pressed={active}
              onClick={() => chooseResource(resource.id)}
              className={'focus-ring flex min-h-11 w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[12px] ' +
                (active ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-subtle')}>
              {resource.kind === 'slides' ? <Presentation size={16} className="shrink-0" aria-hidden="true" />
                : <FileText size={16} className="shrink-0" aria-hidden="true" />}
              <span className="min-w-0 flex-1 font-semibold"><span className={touch ? "block break-words text-sm" : "block truncate"}>{resource.name}</span>{touch && resource.visibility === 'present-only' && <span className="block text-xs font-normal text-muted">Present only · not saved to Class Memory</span>}</span>
              {active ? <Check size={16} className="shrink-0" aria-hidden="true" /> : null}
            </button>
          }) : <p className="rounded-[8px] bg-[#F7F9FC] p-3 text-[12px] text-muted">{emptyResourceMessage}</p>}
        </div>
        {/* The Board button already opens the current board. Only show a
            separate sheet list when direct sheet selection actually helps. */}
        {(touch ? boards.length > 0 : boards.length > 1) ? <>
        <div className="my-2 border-t border-line" />
        <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Whiteboards</p>
        <div role="group" aria-label="Whiteboard sheets" className="max-h-[144px] space-y-1 overflow-y-auto">
          {boards.map((board, index) => {
            const active = mode === 'whiteboard' && String(activeBoardId) === String(board.id)
            return <button key={board.id} type="button"
              data-popover-first={active || (mode === 'whiteboard' && !activeBoard && index === 0) ? '' : undefined}
              aria-pressed={active} onClick={() => chooseBoard(board.id)}
              className={'focus-ring flex min-h-11 w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[12px] ' +
                (active ? 'bg-brand-soft text-brand' : 'text-ink hover:bg-subtle')}>
              <Pencil size={16} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-semibold">{board.name || 'Sheet ' + (index + 1)}</span>
              {active ? <Check size={16} className="shrink-0" aria-hidden="true" /> : null}
            </button>
          })}
        </div>
        </> : null}
      </TeachingPopoverPanel>
    </>
  )
}
