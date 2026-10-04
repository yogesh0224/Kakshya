function BrandMark({ compact = false, inverse = false }) {
  const size = compact ? 34 : 38

  return (
    <div className="flex items-center gap-2.5">
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        className="shrink-0"
      >
        <path
          d="M4.5 8.8c0-1.2.98-2.18 2.18-2.18h8.06c2.5 0 4.78 1.1 6.32 2.84v23.12c-1.86-1.72-4.28-2.68-6.8-2.68H6.68A2.18 2.18 0 0 1 4.5 27.72V8.8Z"
          fill="#155EEF"
        />
        <path
          d="M35.5 8.8c0-1.2-.98-2.18-2.18-2.18h-8.06c-2.5 0-4.78 1.1-6.32 2.84v23.12c1.86-1.72 4.28-2.68 6.8-2.68h7.58a2.18 2.18 0 0 0 2.18-2.18V8.8Z"
          fill="#155EEF"
        />
        <path
          d="M20 10.5c-1.34-1.55-3.24-2.5-5.32-2.5H8.1v19.9h6.42c2 0 3.93.7 5.48 1.97V10.5Z"
          fill="#2772F5"
        />
        <path
          d="M20 10.5c1.34-1.55 3.24-2.5 5.32-2.5h6.58v19.9h-6.42c-2 0-3.93.7-5.48 1.97V10.5Z"
          fill="#0E4FDB"
        />
      </svg>

      {!compact && (
        <span className={'text-[21px] font-semibold tracking-[-0.035em] ' + (inverse ? 'text-white' : 'text-ink')}>
          Kakshya
        </span>
      )}
    </div>
  )
}

export default BrandMark
