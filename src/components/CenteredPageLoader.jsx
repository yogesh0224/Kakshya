import { BookOpen } from 'lucide-react'

// One centered waiting state for lazy route chunks, session verification and
// initial class-directory loads. Do not use this for background refreshes:
// cached authorized content should remain on screen.
export default function CenteredPageLoader({
  title = 'Opening Kakshya…',
  description = 'Preparing your workspace.',
  announce = true,
}) {
  return (
    <div
      role={announce ? 'status' : undefined}
      aria-live={announce ? 'polite' : undefined}
      aria-busy={announce ? true : undefined}
      aria-atomic={announce ? 'true' : undefined}
      className="mx-auto w-full max-w-[420px] rounded-[20px] border border-line bg-white px-6 py-9 text-center shadow-[0_16px_48px_rgba(16,24,40,0.06)] sm:px-9"
    >
      <span className="relative mx-auto grid h-[72px] w-[72px] place-items-center" aria-hidden="true">
        <span className="absolute inset-0 rounded-full border-[3px] border-brand/10" />
        <span className="absolute inset-0 animate-spin rounded-full border-[3px] border-transparent border-t-brand motion-reduce:animate-none" />
        <span className="grid h-[52px] w-[52px] place-items-center rounded-[16px] bg-brand-soft text-brand">
          <BookOpen size={25} strokeWidth={1.8} />
        </span>
      </span>
      <p className="mt-5 text-[17px] font-semibold tracking-[-0.02em] text-ink">
        {title}
      </p>
      <p className="mx-auto mt-2 max-w-[310px] text-[13px] leading-[21px] text-muted">
        {description}
      </p>
      <div className="mx-auto mt-6 flex w-fit items-center gap-2" aria-hidden="true">
        <span className="h-1.5 w-1.5 rounded-full bg-brand/70" />
        <span className="h-1.5 w-1.5 rounded-full bg-brand/40" />
        <span className="h-1.5 w-1.5 rounded-full bg-brand/20" />
      </div>
    </div>
  )
}
