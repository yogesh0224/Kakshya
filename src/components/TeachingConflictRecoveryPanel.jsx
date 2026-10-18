import { Download, ShieldAlert } from 'lucide-react'
import { summarizeTeachingRecoveryCopy } from '../lib/teachingConflictRecovery'

export function TeachingConflictRecoveryPanel({ copy, error = '', onDownload }) {
  if (!copy) return null
  const summary = summarizeTeachingRecoveryCopy(copy)
  return (
    <section role="region" aria-label="Unsaved lesson recovery copy"
      className="mx-3 mt-3 rounded-[10px] border border-attention/35 bg-attention-soft px-3 py-3 text-[12px] text-[#713F12]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[160px] flex-1">
          <p className="flex items-center gap-1.5 font-semibold">
            <ShieldAlert size={16} aria-hidden="true" /> Unsaved lesson recovery copy
          </p>
          <p className="mt-1 leading-5">
            Kakshya prepared a separate browser copy of this tab's teaching work.
            It has <strong>{summary.strokeCount} strokes across {summary.targets.length} annotated surfaces</strong>.
            This is not the authoritative Class Memory and has not been merged.
          </p>
        </div>
        <button type="button" onClick={onDownload}
          className="focus-ring inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] border border-attention/35 bg-white px-3 text-[12px] font-semibold text-[#713F12] hover:bg-[#FFFAEB]">
          <Download size={15} aria-hidden="true" /> Download recovery copy
        </button>
      </div>
      {summary.targets.length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Saved local annotation surfaces">
          {summary.targets.slice(0, 4).map((target, index) => (
            <li key={index} className="rounded-full border border-attention/25 bg-white px-2 py-1">
              {target.label} · {target.strokes} marks
            </li>
          ))}
          {summary.targets.length > 4 ? <li className="px-1 py-1">+ {summary.targets.length - 4} more</li> : null}
        </ul>
      ) : null}
      <p className="mt-2 text-[11px] leading-4">
        The JSON download may contain teacher-private materials. Keep it on a trusted device.
        It is a safety copy for manual recovery, not an automatic lesson import.
      </p>
      {error ? <p role="alert" className="mt-2 font-semibold text-danger">{error}</p> : null}
    </section>
  )
}
