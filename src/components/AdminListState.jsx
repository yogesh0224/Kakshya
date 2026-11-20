import { AlertCircle, Inbox, Loader2, RefreshCw, RotateCcw } from 'lucide-react'

// Reused by staff lists. Never show "no records" if the server has failed.
export default function AdminListState({
  state, error, emptyTitle, emptyDescription, filtered = false, filteredTitle,
  onRetry, onClear, clearLabel = 'Clear filters',
}) {
  if (state === 'ready') return null

  const loading = state === 'loading'
  const failed = state === 'error'
  const Icon = loading ? Loader2 : failed ? AlertCircle : Inbox
  const title = loading ? 'Checking records…'
    : failed ? 'Could not load records'
      : filtered ? filteredTitle || 'No matching results' : emptyTitle || 'No records yet'

  return (
    <div role={failed ? 'alert' : 'status'} aria-live={failed ? 'assertive' : 'polite'}
      aria-busy={loading}
      className="flex flex-col items-center px-4 py-10 text-center">
      <Icon size={23} aria-hidden="true"
        className={(loading ? 'animate-spin text-brand' : failed ? 'text-danger' : 'text-muted')} />
      <p className="mt-3 text-[14px] font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-[430px] text-[12px] leading-5 text-muted">
        {loading ? 'Loading this view.' :
          failed ? error || 'Please retry. Existing records have not been verified.' :
            filtered ? 'Try clearing the search or filters.' :
              emptyDescription || 'New records will appear here.'}
      </p>
      {!loading && (failed || filtered) ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {failed && typeof onRetry === 'function' ? (
            <button type="button" onClick={onRetry}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-white px-3 text-[12px] font-semibold text-ink hover:bg-subtle">
              <RefreshCw size={15} aria-hidden="true"/> Retry
            </button>
          ) : null}
          {filtered && typeof onClear === 'function' ? (
            <button type="button" onClick={onClear}
              className="focus-ring inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-3 text-[12px] font-semibold text-white hover:bg-brand-strong">
              <RotateCcw size={15} aria-hidden="true"/> {clearLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
