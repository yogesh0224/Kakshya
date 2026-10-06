import { useEffect, useRef, useState } from 'react'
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
  const frameRef = useRef(null)
  const [scale, setScale] = useState(1)
  const baseWidth = 840
  const baseHeight = 472.5

  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return undefined

    function measure() {
      const width = frame.getBoundingClientRect().width
      if (!width) return
      setScale(width / baseWidth)
    }

    measure()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }

    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={frameRef}
      className="relative aspect-[16/9] w-full overflow-hidden rounded-[10px] border border-[#E1E6ED] bg-white shadow-[0_12px_36px_rgba(16,24,40,0.09)]"
    >
      <div
        className="absolute left-0 top-0 flex origin-top-left bg-white"
        style={{
          width: baseWidth + 'px',
          height: baseHeight + 'px',
          transform: 'scale(' + scale + ')',
        }}
      >
        <div className="w-[8px] shrink-0 bg-[#E85D2A]" />

        <div className="grid min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto] p-9">
          <div className="grid grid-cols-[minmax(0,1fr)_240px] items-start gap-4">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase leading-4 tracking-[0.09em] text-[#C94F21]">
                {snapshot.eyebrow}
              </p>
              <h2 className="mt-2 text-[26px] font-semibold leading-[1.08] tracking-[-0.04em] text-ink">
                {snapshot.title}
              </h2>
              <p className="mt-2 max-w-[610px] text-[13px] leading-6 text-[#475467]">
                {snapshot.body}
              </p>
            </div>

            <div className="rounded-[10px] border border-[#E4E9F0] bg-[#F8FAFC] px-3.5 py-3">
              <p className="text-[12px] font-semibold uppercase leading-4 tracking-[0.05em] text-muted">
                Key idea
              </p>
              <p className="mt-1.5 text-[13px] font-semibold leading-5 text-[#34415B]">
                Remove partial dependency by separating attributes into the relation they fully depend on.
              </p>
            </div>
          </div>

          <div className="mt-5 grid min-h-0 grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] items-stretch gap-3">
            <div className="flex min-h-0 min-w-0 flex-col justify-center overflow-hidden rounded-[11px] border border-[#F0D4CE] bg-[#FFF8F6] p-5">
              <p className="text-[12px] font-semibold uppercase leading-4 tracking-[0.06em] text-danger">
                Before
              </p>
              <p className="mt-3 break-words text-[15px] font-medium leading-6 text-[#34415B]">
                {snapshot.before}
              </p>
              <p className="mt-auto pt-4 text-[12px] leading-5 text-[#7A514A]">
                Student and course details repeat inside one combined relation.
              </p>
            </div>

            <div className="grid place-items-center">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#F2F4F7] text-[16px] text-[#667085]" aria-hidden="true">
                →
              </span>
            </div>

            <div className="flex min-h-0 min-w-0 flex-col justify-center overflow-hidden rounded-[11px] border border-[#CAE6D8] bg-[#F5FBF8] p-5">
              <p className="text-[12px] font-semibold uppercase leading-4 tracking-[0.06em] text-success-strong">
                After
              </p>
              <p className="mt-3 break-words text-[15px] font-medium leading-6 text-[#34415B]">
                {snapshot.after}
              </p>
              <p className="mt-auto pt-4 text-[12px] leading-5 text-[#426A55]">
                Each relation now keeps attributes with the key they depend on.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <div className="flex items-center justify-between gap-4 border-t border-[#E8ECF2] pt-3 text-[12px] text-muted">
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
