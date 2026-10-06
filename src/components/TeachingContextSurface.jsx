import { TeachingTraceOverlay } from './ClassMemoryCanvas'
import { buildTeachingContextSnapshot, resolveTeachingContextSnapshot } from '../lib/classMemoryContext'

function SurfaceFooter({ snapshot, label }) {
  return (
    <div className="mt-auto flex items-center justify-between gap-4 border-t border-[#E8ECF2] pt-3 ui-meta text-muted">
      <span className="truncate">{snapshot.resourceName}</span>
      <span className="shrink-0 font-medium text-[#667085]">{label}</span>
    </div>
  )
}

function TeachingNote({ snapshot }) {
  return (
    <div className="flex min-h-[500px] w-full flex-col rounded-[10px] border border-[#E1E6ED] bg-white px-7 py-7 shadow-[0_10px_32px_rgba(16,24,40,0.08)] sm:px-11 sm:py-9">
      <div className="border-b border-[#EEF1F5] pb-5">
        <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-brand">{snapshot.eyebrow}</p>
        <h2 className="mt-2 text-[24px] font-semibold tracking-[-0.035em] text-ink">{snapshot.title}</h2>
        <p className="mt-2 max-w-[620px] ui-body-sm leading-6 text-[#475467]">{snapshot.body}</p>
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_220px]">
        <div className="rounded-[10px] border border-brand/15 bg-[#F7F9FE] p-4">
          <p className="ui-label text-brand">{snapshot.calloutTitle}</p>
          <p className="mt-1.5 ui-body-sm leading-6 text-[#34415B]">{snapshot.calloutBody}</p>
        </div>

        <div className="grid gap-2">
          {(snapshot.concepts || []).map((concept) => (
            <div key={concept.title} className="flex items-center justify-between gap-3 rounded-[9px] border border-[#E7EBF0] bg-[#FCFDFE] px-3 py-2.5">
              <p className="text-[13px] font-semibold text-ink">{concept.title}</p>
              <p className="ui-meta text-muted">{concept.detail}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-8">
        <SurfaceFooter snapshot={snapshot} label={'Page ' + snapshot.page} />
      </div>
    </div>
  )
}

function TeachingSlide({ snapshot }) {
  return (
    <div className="aspect-[16/9] w-full overflow-hidden rounded-[10px] border border-[#E1E6ED] bg-white shadow-[0_12px_36px_rgba(16,24,40,0.09)]">
      <div className="flex h-full">
        <div className="w-[5px] shrink-0 bg-[#E85D2A] sm:w-[8px]" />

        <div className="grid min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto] p-3 sm:p-5 md:p-7 lg:p-9">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(92px,34%)] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_190px] sm:gap-3 lg:grid-cols-[minmax(0,1fr)_240px] lg:gap-4">
            <div className="min-w-0">
              <p className="text-[8px] font-semibold uppercase leading-3 tracking-[0.08em] text-[#C94F21] sm:text-[10px] sm:leading-4 lg:text-[12px]">
                {snapshot.eyebrow}
              </p>
              <h2 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-[1.08] tracking-[-0.035em] text-ink sm:mt-1.5 sm:text-[20px] md:text-[23px] lg:mt-2 lg:text-[26px]">
                {snapshot.title}
              </h2>
              <p className="mt-1 line-clamp-2 max-w-[610px] text-[8.5px] leading-[12px] text-[#475467] sm:mt-1.5 sm:text-[10.5px] sm:leading-[15px] md:text-[12px] md:leading-[18px] lg:mt-2 lg:text-[13px] lg:leading-6">
                {snapshot.body}
              </p>
            </div>

            <div className="min-w-0 rounded-[6px] border border-[#E4E9F0] bg-[#F8FAFC] px-2 py-1.5 sm:rounded-[8px] sm:px-2.5 sm:py-2 lg:rounded-[10px] lg:px-3.5 lg:py-3">
              <p className="text-[7.5px] font-semibold uppercase leading-3 tracking-[0.05em] text-muted sm:text-[9px] sm:leading-4 lg:text-[12px]">
                Key idea
              </p>
              <p className="mt-0.5 line-clamp-3 text-[8px] leading-[11px] text-[#34415B] sm:mt-1 sm:text-[10px] sm:leading-[14px] lg:mt-1.5 lg:text-[13px] lg:leading-5">
                Remove partial dependency by separating attributes into the relation they fully depend on.
              </p>
            </div>
          </div>

          <div className="mt-2 grid min-h-0 grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)] items-stretch gap-1.5 sm:mt-3 sm:grid-cols-[minmax(0,1fr)_28px_minmax(0,1fr)] sm:gap-2 md:mt-4 md:grid-cols-[minmax(0,1fr)_34px_minmax(0,1fr)] lg:mt-5 lg:grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] lg:gap-3">
            <div className="flex min-h-0 min-w-0 flex-col justify-center overflow-hidden rounded-[7px] border border-[#F0D4CE] bg-[#FFF8F6] p-2 sm:rounded-[9px] sm:p-3 lg:rounded-[11px] lg:p-5">
              <p className="text-[7.5px] font-semibold uppercase leading-3 tracking-[0.05em] text-danger sm:text-[9px] sm:leading-4 lg:text-[12px]">
                Before
              </p>
              <p className="mt-1 break-words text-[8px] font-medium leading-[11px] text-[#34415B] sm:mt-1.5 sm:text-[10px] sm:leading-[14px] md:text-[11px] md:leading-4 lg:mt-3 lg:text-[15px] lg:leading-6">
                {snapshot.before}
              </p>
              <p className="mt-auto hidden pt-2 text-[9px] leading-[13px] text-[#7A514A] md:block lg:pt-4 lg:text-[12px] lg:leading-5">
                Student and course details repeat inside one combined relation.
              </p>
            </div>

            <div className="grid place-items-center">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-[#F2F4F7] text-[10px] text-[#667085] sm:h-6 sm:w-6 sm:text-[12px] lg:h-8 lg:w-8 lg:text-[16px]" aria-hidden="true">
                →
              </span>
            </div>

            <div className="flex min-h-0 min-w-0 flex-col justify-center overflow-hidden rounded-[7px] border border-[#CAE6D8] bg-[#F5FBF8] p-2 sm:rounded-[9px] sm:p-3 lg:rounded-[11px] lg:p-5">
              <p className="text-[7.5px] font-semibold uppercase leading-3 tracking-[0.05em] text-success-strong sm:text-[9px] sm:leading-4 lg:text-[12px]">
                After
              </p>
              <p className="mt-1 break-words text-[8px] font-medium leading-[11px] text-[#34415B] sm:mt-1.5 sm:text-[10px] sm:leading-[14px] md:text-[11px] md:leading-4 lg:mt-3 lg:text-[15px] lg:leading-6">
                {snapshot.after}
              </p>
              <p className="mt-auto hidden pt-2 text-[9px] leading-[13px] text-[#426A55] md:block lg:pt-4 lg:text-[12px] lg:leading-5">
                Each relation now keeps attributes with the key they depend on.
              </p>
            </div>
          </div>

          <div className="pt-1.5 sm:pt-2 lg:pt-4">
            <div className="flex items-center justify-between gap-2 border-t border-[#E8ECF2] pt-1.5 text-[7.5px] leading-3 text-muted sm:pt-2 sm:text-[9px] sm:leading-4 lg:pt-3 lg:text-[12px]">
              <span className="truncate">{snapshot.resourceName}</span>
              <span className="shrink-0 font-medium text-[#667085]">Slide {snapshot.page}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function TeachingDiagram({ snapshot }) {
  const entities = Object.fromEntries((snapshot.entities || []).map((item) => [item.id, item]))

  return (
    <div className="w-full rounded-[10px] border border-[#E1E6ED] bg-white p-7 shadow-[0_10px_32px_rgba(16,24,40,0.08)]">
      <div className="border-b border-[#EEF1F5] pb-4">
        <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-brand">{snapshot.eyebrow}</p>
        <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
      </div>

      <div className="relative mx-auto mt-6 h-[330px] max-w-[640px]">
        <div className="absolute left-[3%] top-[8%] w-[30%] rounded-[9px] border border-brand/25 bg-[#F7F9FE] p-3.5 text-center shadow-sm">
          <p className="ui-label text-ink">{entities.student?.title || 'STUDENT'}</p>
          <p className="mt-1 ui-meta text-muted">{entities.student?.detail}</p>
        </div>
        <div className="absolute right-[3%] top-[8%] w-[30%] rounded-[9px] border border-brand/25 bg-[#F7F9FE] p-3.5 text-center shadow-sm">
          <p className="ui-label text-ink">{entities.course?.title || 'COURSE'}</p>
          <p className="mt-1 ui-meta text-muted">{entities.course?.detail}</p>
        </div>
        <div className="absolute bottom-[8%] left-1/2 w-[34%] -translate-x-1/2 rounded-[9px] border border-secondary/25 bg-[#F8F7FF] p-3.5 text-center shadow-sm">
          <p className="ui-label text-ink">{entities.enrollment?.title || 'ENROLLMENT'}</p>
          <p className="mt-1 ui-meta text-muted">{entities.enrollment?.detail}</p>
        </div>
        <div className="absolute left-[33%] top-[23%] h-px w-[34%] bg-[#B6C5DD]" />
        <div className="absolute left-1/2 top-[23%] h-[53%] w-px -translate-x-1/2 bg-[#B6C5DD]" />
      </div>

      <SurfaceFooter snapshot={snapshot} label="Diagram" />
    </div>
  )
}

function GenericResourceSurface({ snapshot }) {
  const label =
    snapshot.resourceKind === 'slides'
      ? 'Slide ' + snapshot.page
      : snapshot.resourceKind === 'image'
        ? 'Image'
        : snapshot.resourceKind === 'link'
          ? 'Reference'
          : 'Page ' + snapshot.page

  return (
    <div className="flex min-h-[390px] w-full flex-col rounded-[10px] border border-[#E1E6ED] bg-white p-7 shadow-[0_10px_32px_rgba(16,24,40,0.08)] sm:p-9">
      <div className="border-b border-[#EEF1F5] pb-5">
        <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-brand">{snapshot.eyebrow}</p>
        <h2 className="mt-2 break-words text-[23px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
        <p className="mt-2 max-w-[620px] ui-body-sm leading-6 text-[#475467]">{snapshot.body}</p>
      </div>

      <div className="flex flex-1 items-center justify-center py-10">
        <div className="max-w-[520px] rounded-[10px] border border-dashed border-line bg-[#F8FAFD] px-5 py-7 text-center">
          <p className="ui-label text-ink">Prototype resource preview</p>
          <p className="mt-1.5 ui-meta leading-5 text-muted">
            Kakshya has not rendered the original file bytes here. The saved classroom copy only claims the resource position and teacher annotations that were actually captured.
          </p>
        </div>
      </div>

      <SurfaceFooter snapshot={snapshot} label={label} />
    </div>
  )
}

function TeachingReference({ snapshot }) {
  return (
    <div className="flex min-h-[390px] w-full items-center justify-center rounded-[10px] border border-[#E1E6ED] bg-white p-8 shadow-[0_10px_32px_rgba(16,24,40,0.08)]">
      <div className="max-w-[480px] text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] border border-brand/15 bg-brand-soft text-[22px] text-brand" aria-hidden="true">↗</span>
        <p className="mt-5 ui-meta font-semibold uppercase tracking-[0.07em] text-brand">{snapshot.eyebrow}</p>
        <h2 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink">{snapshot.title}</h2>
        <p className="mt-2 ui-body-sm leading-6 text-[#475467]">{snapshot.body}</p>
      </div>
    </div>
  )
}

function teachingSurfaceWidth(snapshot, { compact, reading }) {
  if (reading) {
    if (snapshot.format === 'teaching-slide') return 'max-w-[920px]'
    if (snapshot.format === 'teaching-note') return 'max-w-[880px]'
    return 'max-w-[900px]'
  }

  if (compact) {
    if (snapshot.format === 'teaching-slide') return 'max-w-[760px]'
    if (snapshot.format === 'teaching-note') return 'max-w-[680px]'
    return 'max-w-[720px]'
  }

  if (snapshot.format === 'teaching-slide') return 'max-w-[840px]'
  if (snapshot.format === 'teaching-note') return 'max-w-[740px]'
  return 'max-w-[780px]'
}

export function TeachingContextSurface({
  resource,
  page = 1,
  artifact = null,
  strokes = null,
  overlay = null,
  compact = false,
  reading = false,
  className = '',
}) {
  const snapshot = artifact
    ? resolveTeachingContextSnapshot(artifact)
    : buildTeachingContextSnapshot(resource, page)
  const annotationStrokes = strokes || artifact?.strokes || []
  const widthClass = teachingSurfaceWidth(snapshot, { compact, reading })

  return (
    <div className={'relative mx-auto w-full ' + widthClass + ' ' + className}>
      {snapshot.format === 'resource-placeholder' ? (
        <GenericResourceSurface snapshot={snapshot} />
      ) : snapshot.format === 'teaching-slide' ? (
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
