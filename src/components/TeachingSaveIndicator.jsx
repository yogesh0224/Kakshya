import { CheckCircle2, CircleAlert, Loader2 } from 'lucide-react'

export default function TeachingSaveIndicator({ state, compact = false }) {
  const failed = state === 'error' || state === 'conflict'
  const saved = state === 'saved'
  const title = failed
    ? 'Save issue — changes may not be committed. Use Retry saves.'
    : saved ? 'Current lesson changes saved.' : 'Saving lesson changes…'
  const Icon = failed ? CircleAlert : saved ? CheckCircle2 : Loader2
  return (
    <span role={failed ? 'alert' : 'status'} title={title}
      aria-label={title}
      className={'inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold ' +
        (failed ? 'bg-danger-soft text-danger' : saved ? 'bg-success-soft text-success-strong' : 'bg-subtle text-muted') +
        (compact ? '' : ' sm:text-[12px]')}>
      <Icon size={13} aria-hidden="true" />
      {failed ? 'Save issue' : saved ? 'Saved' : 'Saving…'}
    </span>
  )
}
