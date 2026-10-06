import { TeachingTraceOverlay } from './ClassMemoryCanvas'
import { buildTeachingContextSnapshot, resolveTeachingContextSnapshot } from '../lib/classMemoryContext'

function TeachingNote({ snapshot }) {
  return (
    <div className="mx-auto w-full max-w-[720px] rounded-[8px] bg-white px-8 py-7 shadow-sm sm:px-12 sm:py-10">
      <p className="ui-meta font-medium uppercase tracking-[0.08em] text-muted">{snapshot.eyebrow}</p>
      <h2 className="mt-3 text-[22px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
      <p className="mt-2 ui-body-sm text-[#475467]">{snapshot.body}</p>

      <div className="mt-6 rounded-[10px] border border-brand/20 bg-brand-soft/40 p-4">
        <p className="ui-label text-brand">{snapshot.calloutTitle}</p>
        <p className="mt-1 ui-body-sm text-[#34415B]">{snapshot.calloutBody}</p>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {(snapshot.concepts || []).map((concept) => (
          <div key={concept.title} className="rounded-[9px] border border-line bg-[#FCFDFE] p-3">
            <p className="text-[13px] font-semibold text-ink">{concept.title}</p>
            <p className="mt-1 ui-meta text-muted">{concept.detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 flex items-center justify-between border-t border-line pt-3 ui-meta text-muted">
        <span>{snapshot.resourceName}</span>
        <span>Page {snapshot.page}</span>
      </div>
    </div>
  )
}

function TeachingSlide({ snapshot }) {
  return (
    <div className="mx-auto aspect-[16/9] w-full max-w-[820px] overflow-hidden rounded-[8px] bg-white shadow-sm">
      <div className="flex h-full">
        <div className="w-[10px] bg-[#F05B2B]" />
        <div className="flex flex-1 flex-col p-8 sm:p-10">
          <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-[#E0561B]">{snapshot.eyebrow}</p>
          <h2 className="mt-3 text-[26px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
          <p className="mt-2 max-w-[620px] ui-body-sm text-[#475467]">{snapshot.body}</p>

          <div className="mt-6 grid flex-1 grid-cols-[1fr_44px_1fr] items-center gap-3">
            <div className="rounded-[10px] border border-danger/20 bg-danger-soft p-4">
              <p className="ui-label text-danger">Before</p>
              <p className="mt-2 ui-body-sm text-[#475467]">{snapshot.before}</p>
            </div>
            <div className="text-center text-[18px] text-muted">→</div>
            <div className="rounded-[10px] border border-success/20 bg-success-soft p-4">
              <p className="ui-label text-success-strong">After</p>
              <p className="mt-2 ui-body-sm text-[#475467]">{snapshot.after}</p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between ui-meta text-muted">
            <span>{snapshot.resourceName}</span>
            <span>Slide {snapshot.page}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function TeachingDiagram({ snapshot }) {
  const entities = Object.fromEntries((snapshot.entities || []).map((item) => [item.id, item]))

  return (
    <div className="mx-auto w-full max-w-[760px] rounded-[8px] bg-white p-7 shadow-sm">
      <div>
        <p className="ui-meta font-medium uppercase tracking-[0.08em] text-muted">{snapshot.eyebrow}</p>
        <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
      </div>

      <div className="relative mx-auto mt-7 h-[330px] max-w-[620px]">
        <div className="absolute left-[4%] top-[8%] w-[29%] rounded-[8px] border-2 border-brand/30 bg-brand-soft p-3 text-center">
          <p className="ui-label text-ink">{entities.student?.title || 'STUDENT'}</p>
          <p className="mt-1 ui-meta text-muted">{entities.student?.detail}</p>
        </div>
        <div className="absolute right-[4%] top-[8%] w-[29%] rounded-[8px] border-2 border-brand/30 bg-brand-soft p-3 text-center">
          <p className="ui-label text-ink">{entities.course?.title || 'COURSE'}</p>
          <p className="mt-1 ui-meta text-muted">{entities.course?.detail}</p>
        </div>
        <div className="absolute bottom-[8%] left-1/2 w-[32%] -translate-x-1/2 rounded-[8px] border-2 border-secondary/30 bg-secondary-soft p-3 text-center">
          <p className="ui-label text-ink">{entities.enrollment?.title || 'ENROLLMENT'}</p>
          <p className="mt-1 ui-meta text-muted">{entities.enrollment?.detail}</p>
        </div>
        <div className="absolute left-[33%] top-[22%] h-px w-[34%] bg-brand/30" />
        <div className="absolute left-1/2 top-[22%] h-[54%] w-px -translate-x-1/2 bg-brand/30" />
      </div>

      <p className="mt-3 truncate ui-meta text-muted">{snapshot.resourceName}</p>
    </div>
  )
}

function TeachingReference({ snapshot }) {
  return (
    <div className="mx-auto flex min-h-[360px] w-full max-w-[760px] items-center justify-center rounded-[8px] bg-white p-8 shadow-sm">
      <div className="max-w-[460px] text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-[24px] text-brand" aria-hidden="true">↗</span>
        <p className="mt-5 ui-meta font-semibold uppercase tracking-[0.06em] text-muted">{snapshot.eyebrow}</p>
        <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
        <p className="mt-2 ui-body-sm text-[#475467]">{snapshot.body}</p>
      </div>
    </div>
  )
}

export function TeachingContextSurface({
  resource,
  page = 1,
  artifact = null,
  strokes = null,
  overlay = null,
  className = '',
}) {
  const snapshot = artifact
    ? resolveTeachingContextSnapshot(artifact)
    : buildTeachingContextSnapshot(resource, page)
  const annotationStrokes = strokes || artifact?.strokes || []
  const widthClass =
    snapshot.format === 'teaching-slide'
      ? 'max-w-[820px]'
      : snapshot.format === 'teaching-note'
        ? 'max-w-[720px]'
        : 'max-w-[760px]'

  return (
    <div className={'relative mx-auto w-full ' + widthClass + ' ' + className}>
      {snapshot.format === 'teaching-slide' ? (
        <TeachingSlide snapshot={snapshot} />
      ) : snapshot.format === 'er-diagram' ? (
        <TeachingDiagram snapshot={snapshot} />
      ) : snapshot.format === 'external-reference' ? (
        <TeachingReference snapshot={snapshot} />
      ) : (
        <TeachingNote snapshot={snapshot} />
      )}
      <TeachingTraceOverlay strokes={annotationStrokes} className="z-20" />
      {overlay}
    </div>
  )
}
