import { RefreshCw } from 'lucide-react'
import { getAuthSession } from '../lib/localAuth'
import { retryClassroomDirectory } from '../lib/useClassroomDirectory'

// This notice never suggests there are no classes until Django's directory
// request actually finishes. Previously an empty initial cache looked like
// no joined/teaching classes even though the network request was still pending.
export function ClassroomLoadNotice({ directory, compact = false }) {
  if (getAuthSession()?.authSource !== 'django') return null
  if (directory.status === 'loading') {
    return (
      <p role="status" className={
        'flex items-center gap-2 rounded-lg border border-line bg-white text-[12px] text-muted ' +
        (compact ? 'px-3 py-2' : 'px-4 py-3')
      }>
        <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
        Updating your joined and teaching classes…
      </p>
    )
  }
  if (directory.status !== 'error') return null
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-attention/25 bg-attention-soft px-4 py-3">
      <span className="text-[12px] font-medium text-[#7A4A05]">
        {directory.error || 'Could not refresh your classes.'} Previously loaded classes remain available.
      </span>
      <button type="button" onClick={() => { void retryClassroomDirectory() }}
        className="focus-ring inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-attention/30 bg-white px-3 text-[12px] font-semibold text-[#7A4A05] hover:bg-attention-soft">
        <RefreshCw size={13} aria-hidden="true" /> Retry classes
      </button>
    </div>
  )
}
