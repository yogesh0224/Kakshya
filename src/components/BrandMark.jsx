function BrandMark({ compact = false }) {
  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={[
          'relative inline-flex shrink-0 items-center justify-center',
          compact ? 'h-9 w-9' : 'h-10 w-10',
        ].join(' ')}
      >
        <span className="absolute left-[4px] top-[7px] h-[25px] w-[14px] rounded-l-[5px] rounded-r-[2px] bg-brand" />
        <span className="absolute right-[4px] top-[7px] h-[25px] w-[14px] rounded-l-[2px] rounded-r-[5px] bg-brand" />
        <span className="absolute left-1/2 top-[9px] h-[22px] w-px -translate-x-1/2 bg-surface/80" />
      </span>
      {!compact && (
        <span className="text-[22px] font-semibold tracking-[-0.035em] text-ink">
          Kakshya
        </span>
      )}
    </div>
  )
}

export default BrandMark
