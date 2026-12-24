import { useEffect } from 'react'
import { Check, ChevronDown, Palette } from 'lucide-react'
import { WHITEBOARD_BACKGROUNDS, normalizeWhiteboardBackground, whiteboardBackgroundStyle } from '../lib/whiteboardBackground'
import { TeachingPopoverPanel, useTeachingPopover } from './TeachingPopover'

export default function WhiteboardBackgroundPicker({ value, onChange, disabled = false, active = true }) {
  const popover = useTeachingPopover({ width: 304, align: 'end' })
  useEffect(() => { if (!active) popover.setOpen(false) }, [active])
  const selected = normalizeWhiteboardBackground(value)
  const current = WHITEBOARD_BACKGROUNDS.find((item) => item.id === selected)
  function choose(id) {
    popover.close(true)
    if (id !== selected) onChange?.(id)
  }
  return (
    <>
      <button type="button" ref={popover.triggerRef} disabled={disabled}
        onClick={() => popover.setOpen((open) => !open)}
        aria-label="Whiteboard background" aria-expanded={popover.open}
        aria-haspopup="dialog" aria-controls="whiteboard-background-menu"
        className="focus-ring flex h-9 max-w-[190px] items-center gap-2 rounded-[9px] border border-line bg-white px-2.5 text-[12px] font-semibold text-ink hover:bg-subtle disabled:cursor-wait disabled:opacity-50"
      >
        <Palette size={15} className="shrink-0 text-muted" aria-hidden="true" />
        <span className="hidden sm:inline text-muted">Paper</span>
        <span className="truncate">{current?.label || 'Light grid'}</span>
        <ChevronDown size={14} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
      </button>
      <TeachingPopoverPanel popover={popover} id="whiteboard-background-menu" label="Choose whiteboard background">
        <p className="px-1 text-[13px] font-semibold text-ink">Board appearance</p>
        <p className="mb-3 px-1 text-[11px] text-muted">Select a paper or board style.</p>
        <div role="group" aria-label="Whiteboard background presets" className="grid grid-cols-2 gap-2">
          {WHITEBOARD_BACKGROUNDS.map((preset, index) => (
            <button key={preset.id} type="button" disabled={disabled}
              data-popover-first={index === 0 ? '' : undefined}
              aria-pressed={selected === preset.id}
              onClick={() => choose(preset.id)}
              className={'focus-ring rounded-[9px] border p-2 text-left ' +
                (selected === preset.id ? 'border-brand bg-brand-soft' : 'border-line bg-white hover:border-brand/40 hover:bg-subtle')}>
              <span className="relative block h-12 overflow-hidden rounded-[6px] border border-black/10" style={whiteboardBackgroundStyle(preset.id)}>
                {selected === preset.id ? (
                  <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-brand text-white">
                    <Check size={12} aria-hidden="true" />
                  </span>
                ) : null}
              </span>
              <span className="mt-2 block truncate text-[11px] font-semibold text-ink">{preset.label}</span>
            </button>
          ))}
        </div>
      </TeachingPopoverPanel>
    </>
  )
}
