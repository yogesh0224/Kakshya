import { useCallback, useEffect, useMemo, useState } from 'react'
import { safeSnapshotResourceUrl } from '../lib/resourceNavigation'
import { TeachingTraceOverlay } from './ClassMemoryCanvas'
import { editableAnnotationStrokes, retainedAnnotationStrokes } from '../lib/annotationEditing'
import { ResourceDocumentSurface } from './ResourceDocumentSurface'
import { PresentationWorkspace, presentationContentWidth, presentationFitPageWidth } from './PresentationWorkspace'
import { buildTeachingContextSnapshot, resolveTeachingContextSnapshot } from '../lib/classMemoryContext'
import { presentationWritingFrame } from '../lib/presentationViewport'
import { canCropSavedPresentationInk } from '../lib/studyViewerSizing'
import { materialStageBounds, replayMaterialBounds } from '../lib/materialStageBounds'

const EMPTY_CONTEXT_STROKES = Object.freeze([])

function isServerResourceId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || ''),
  )
}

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
        <div className="w-[8px] shrink-0 bg-[#E85D2A]" />
        <div className="grid min-w-0 flex-1 grid-rows-[auto_minmax(0,1fr)_auto] p-7 sm:p-9">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start">
            <div>
              <p className="ui-meta font-semibold uppercase tracking-[0.09em] text-[#C94F21]">{snapshot.eyebrow}</p>
              <h2 className="mt-2 text-[26px] font-semibold tracking-[-0.04em] text-ink">{snapshot.title}</h2>
              <p className="mt-2 max-w-[610px] ui-body-sm leading-6 text-[#475467]">{snapshot.body}</p>
            </div>

            <div className="rounded-[10px] border border-[#E4E9F0] bg-[#F8FAFC] px-3.5 py-3">
              <p className="ui-meta font-semibold uppercase tracking-[0.05em] text-muted">Key idea</p>
              <p className="mt-1.5 ui-label leading-5 text-[#34415B]">
                Remove partial dependency by separating attributes into the relation they fully depend on.
              </p>
            </div>
          </div>

          <div className="mt-5 grid min-h-0 grid-cols-[minmax(0,1fr)_38px_minmax(0,1fr)] items-stretch gap-3">
            <div className="flex min-h-0 flex-col justify-center rounded-[11px] border border-[#F0D4CE] bg-[#FFF8F6] p-4 sm:p-5">
              <p className="ui-meta font-semibold uppercase tracking-[0.06em] text-danger">Before</p>
              <p className="mt-3 text-[15px] font-medium leading-6 text-[#34415B]">{snapshot.before}</p>
              <p className="mt-auto pt-4 ui-meta leading-5 text-[#7A514A]">
                Student and course details repeat inside one combined relation.
              </p>
            </div>

            <div className="grid place-items-center">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#F2F4F7] text-[16px] text-[#667085]" aria-hidden="true">→</span>
            </div>

            <div className="flex min-h-0 flex-col justify-center rounded-[11px] border border-[#CAE6D8] bg-[#F5FBF8] p-4 sm:p-5">
              <p className="ui-meta font-semibold uppercase tracking-[0.06em] text-success-strong">After</p>
              <p className="mt-3 text-[15px] font-medium leading-6 text-[#34415B]">{snapshot.after}</p>
              <p className="mt-auto pt-4 ui-meta leading-5 text-[#426A55]">
                Each relation now keeps attributes with the key they depend on.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <SurfaceFooter snapshot={snapshot} label={'Slide ' + snapshot.page} />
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

function GenericResourceSurface({ snapshot, markCount = 0 }) {
  const originalFileUrl = safeSnapshotResourceUrl(snapshot.resourceKind, snapshot.sourceUrl)
  const label =
    snapshot.resourceKind === 'slides'
      ? 'Slide ' + snapshot.page
      : snapshot.resourceKind === 'image'
        ? 'Image'
        : snapshot.resourceKind === 'link'
          ? 'Reference'
          : 'Page ' + snapshot.page

  return (
    <div className="flex min-h-[250px] w-full flex-col rounded-[10px] border border-[#E1E6ED] bg-white p-6 shadow-[0_8px_24px_rgba(16,24,40,0.06)] sm:p-7">
      <div>
        <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-brand">{snapshot.eyebrow}</p>
        <h2 className="mt-1.5 break-words text-[20px] font-semibold tracking-[-0.025em] text-ink">{snapshot.title}</h2>
        <p className="mt-1.5 max-w-[620px] ui-body-sm leading-5 text-muted">
          Original preview unavailable for this saved classroom copy.
        </p>
      </div>

      <div className="my-5 flex flex-1 items-center rounded-[9px] border border-dashed border-line bg-[#F8FAFD] px-4 py-5">
        <div>
          <p className="ui-label text-ink">Resource position preserved</p>
          <p className="mt-1 ui-meta leading-5 text-muted">
            Kakshya retained the resource identity and position, but does not have the original rendered content for this memory.
          </p>
          {markCount ? (
            <p className="mt-2 ui-meta font-medium text-[#526077]">
              {markCount} teacher mark{markCount === 1 ? '' : 's'} recorded. Marks are not drawn over this placeholder because the original content is unavailable.
            </p>
          ) : null}
          {originalFileUrl ? (
            <a
              href={originalFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring mt-3 inline-flex rounded-[6px] ui-label font-semibold text-brand hover:underline"
            >
              Open original file ↗
            </a>
          ) : null}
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
  // Real uploaded documents must occupy the same full-sized slide frame
  // as workspace-v2 ink, during live presentation AND Class Memory replay.
  // The old 780px live-only cap made PPTX/PDF tiny relative to the canvas.
  // Legacy illustrated demo layouts keep their narrower format.
  if (snapshot.format === 'resource-placeholder' &&
      (reading || isServerResourceId(snapshot.resourceId))) return 'max-w-none'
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
  readingCrop = false,
  stableReaderBounds = null,
  stableWorkspaceAspect = null,
  showWriting = true,
  className = '',
  onDocumentInfo = null,
  previewLoader = undefined,
}) {
  const snapshot = artifact
    ? resolveTeachingContextSnapshot(artifact)
    : buildTeachingContextSnapshot(resource, page)
  const annotationStrokes = strokes || artifact?.strokes || EMPTY_CONTEXT_STROKES
  const [workspaceAspectRatio, setWorkspaceAspectRatio] = useState(null)
  useEffect(() => { setWorkspaceAspectRatio(null) }, [snapshot.resourceId])
  const workspaceStrokes = useMemo(() => editableAnnotationStrokes(annotationStrokes, 'resource'), [annotationStrokes])
  const contentStrokes = useMemo(() => retainedAnnotationStrokes(annotationStrokes, 'resource'), [annotationStrokes])
  const handleDocumentInfo = useCallback((info) => {
    if (Number(info?.aspectRatio) > 0) {
      const ratio = Number(info.aspectRatio)
      setWorkspaceAspectRatio((previous) => previous === ratio ? previous : ratio)
    }
    onDocumentInfo?.(info)
  }, [onDocumentInfo, snapshot.resourceId, snapshot.page])
  const widthClass = teachingSurfaceWidth(snapshot, { compact, reading })

  const surface = (
    <div className={'relative mx-auto w-full ' + widthClass + ' ' + className}>
      {snapshot.format === 'resource-placeholder' && isServerResourceId(snapshot.resourceId) ? (
        <ResourceDocumentSurface
          resourceId={snapshot.resourceId}
          resourceName={snapshot.resourceName}
          resourceKind={snapshot.resourceKind}
          reading={reading}
          previewLoader={previewLoader}
          page={snapshot.page}
          onDocumentInfo={handleDocumentInfo}
        />
      ) : snapshot.format === 'resource-placeholder' ? (
        <GenericResourceSurface snapshot={snapshot} markCount={annotationStrokes.length} />
      ) : snapshot.format === 'teaching-slide' ? (
        <TeachingSlide snapshot={snapshot} />
      ) : snapshot.format === 'er-diagram' ? (
        <TeachingDiagram snapshot={snapshot} />
      ) : snapshot.format === 'external-reference' ? (
        <TeachingReference snapshot={snapshot} />
      ) : (
        <TeachingNote snapshot={snapshot} />
      )}
      {showWriting && contentStrokes.length ? (
        <TeachingTraceOverlay strokes={contentStrokes} className="z-20" />
      ) : null}
      {!workspaceStrokes.length ? overlay : null}
    </div>
  )

  // A moment without ink may still belong to an annotated document.
  // Keep its saved class frame and material size stable across all moments.
  // A teacher may revisit this same deck page without drawing. Keep the
  // reader frame stable even on that unmarked visit; otherwise the slide
  // jumps between full-size and tiny-wide presentations across moments.
  const hasStableWideWorkspace = reading && Number(stableWorkspaceAspect) > 16 / 9 + 0.001
  if (!workspaceStrokes.length && !(reading && stableReaderBounds) && !hasStableWideWorkspace) return surface

  if (!reading) {
    const workspaceContentWidth = presentationContentWidth(
      workspaceAspectRatio,
      snapshot.resourceKind,
    )
    const wideWritingAspect = Math.max(16 / 9, Number(stableWorkspaceAspect) || 16 / 9, ...workspaceStrokes
      .filter((stroke) => stroke?.space === 'workspace-v2')
      .map((stroke) => {
        const ratio = Number(stroke.workspaceAspectRatio)
        return Number.isFinite(ratio) && ratio >= 16 / 9 && ratio <= 8 ? ratio : 16 / 9
      }))
    const hasWideWriting = wideWritingAspect > 16 / 9 + 0.001
    const savedInkViewBox = hasWideWriting
      ? presentationWritingFrame(wideWritingAspect * 1000, 1000).viewBox
      : '0 0 1000 1000'
  
    // Student-only reader bounds use the original material geometry and all
    // stage ink. The same bounds determine the outer reader's Page fit.
    const readerBounds = reading && !hasWideWriting
      ? stableReaderBounds || materialStageBounds(
        workspaceAspectRatio,
        snapshot.resourceKind,
        workspaceStrokes,
      ) : null
  
    return (
      <PresentationWorkspace
        overlay={
          <>
            {showWriting ? <TeachingTraceOverlay strokes={workspaceStrokes} viewBox={savedInkViewBox} className="z-20" /> : null}
            {overlay}
          </>
        }
        contentWidth={workspaceContentWidth}
        pageWidth={hasWideWriting ? presentationFitPageWidth(workspaceAspectRatio, snapshot.resourceKind) : null}
        savedWritingAspect={hasWideWriting ? wideWritingAspect : null}
        readerCrop={reading && !hasWideWriting && readingCrop && canCropSavedPresentationInk(workspaceStrokes)}
        readerBounds={readerBounds}
        readerMode={reading}
        ariaLabel="Saved presentation workspace"
      >
        {surface}
      </PresentationWorkspace>
    )
  }

  const readerBounds = reading ? stableReaderBounds || replayMaterialBounds(
    {resourceArtifacts:[{resourceId:snapshot.resourceId,page:snapshot.page,strokes:workspaceStrokes}]},
    snapshot.resourceId,snapshot.page,workspaceAspectRatio,snapshot.resourceKind,
  ) || materialStageBounds(workspaceAspectRatio,snapshot.resourceKind,workspaceStrokes) : null
  const workspaceContentWidth = presentationContentWidth(workspaceAspectRatio,snapshot.resourceKind)
  const hasModernInk = workspaceStrokes.some(stroke => stroke.space === 'workspace-v2')
  const pageWidth = readerBounds?.pageWidth || (hasModernInk ? presentationFitPageWidth(workspaceAspectRatio,snapshot.resourceKind) : null)

  return (
    <PresentationWorkspace
      overlay={
        <>
          {showWriting ? <TeachingTraceOverlay strokes={workspaceStrokes} viewBox="0 0 1000 1000" className="z-20 overflow-visible" /> : null}
          {overlay}
        </>
      }
      contentWidth={workspaceContentWidth}
      pageWidth={pageWidth}
      readerCrop={false}
      readerBounds={readerBounds}
      readerMode={reading}
      ariaLabel="Saved presentation workspace"
    >
      {surface}
    </PresentationWorkspace>
  )
}
