import { confirmAction } from '../lib/feedback.js'
import { useCallback, useEffect, useState } from 'react'
import { AnnotationLayer, PresenterToolbar } from '../pages/LiveTeachingPage'
import { ResourceDocumentSurface } from './ResourceDocumentSurface'
import {
  PresentationWorkspace, normalizePresentationViewport,
  presentationContentWidth, presentationFitPageWidth,
} from './PresentationWorkspace'
import { fitBoardDocumentViewport, BOARD_MAX_ZOOM } from '../lib/presentationViewport'
import { loadBoardTeacherMaterialPreview } from '../lib/classroomAccessApi'
import { commitTemporaryStrokes, redoTemporaryStrokes, undoTemporaryStrokes } from '../lib/sharedBoardInk'

// Restricted board resources reuse the *actual* teaching presentation and ink
// components. Board resources remain read-only as files; ink now participates
// in the native Django TeachingSession checkpoints owned by the parent desk.
const EMPTY_CAPTURE_STROKES = []
const emptyInk = () => ({ strokes: [], undo: [], redo: [] })

export default function BoardTeacherResourceStage({
  shift, resource, active, onWhiteboard,
  onSelectResource, materials, onInkChanged,
  resourceInk, onResourceInkChange, resourcePages, onResourcePagesChange,
  captureTargetKey = '', onSettledCapture = null,
  focusMode = false, inkSettings, dockTarget, boardOptions,
}) {
  const pages = resourcePages
  const setPages = onResourcePagesChange
  const [aspects, setAspects] = useState({})
  const ink = resourceInk
  const setInk = onResourceInkChange
  const [viewports, setViewports] = useState({})
  const [fits, setFits] = useState({})
  const [stageBounds, setStageBounds] = useState(null)
  const { tool, setTool, penColor, setPenColor, highlightColor, setHighlightColor,
    penSize, setPenSize, highlightSize, setHighlightSize, eraserRadius, setEraserRadius,
    palmErase, setPalmErase } = inkSettings

  useEffect(() => {
    onInkChanged?.(Object.values(ink).some((sheet) => sheet.strokes.length > 0))
  }, [ink, onInkChanged])

  const id = resource?.id || ''
  const page = pages[id] || 1
  const count = Math.max(1, Number(resource?.total || 1))
  const key = id + ':' + page
  const strokes = ink[key] || emptyInk()
  const aspectRatio = aspects[key] || null
  const fit = fits[id] || 'page'
  const resourceKind = resource?.kind || 'pdf'
  const currentViewport = fit === 'manual' ? normalizePresentationViewport(viewports[id], true)
    : fitBoardDocumentViewport(stageBounds, aspectRatio, resourceKind, fit)
  const pdfOwnerKey = [
    'board', shift.id, shift.current_teacher_id, shift.teaching_started_at,
  ].join(':')
  useEffect(() => () => {
    // Removing the class-board teaching desk must not keep a previous
    // teacher's PDF bytes in the renderer's cross-page memory cache.
    void import('../lib/pdfCanvasRenderer.js').then(
      ({ forgetProtectedPdfOwner }) => forgetProtectedPdfOwner(pdfOwnerKey),
    ).catch(() => {})
  }, [pdfOwnerKey])

  const previewLoader = useCallback(
    (resourceId) => loadBoardTeacherMaterialPreview({
      id: shift.id, independent: shift.independent, current_teacher_id: shift.current_teacher_id,
      teaching_started_at: shift.teaching_started_at,
    }, resourceId),
    [shift.id, shift.current_teacher_id, shift.teaching_started_at],
  )
  const onInfo = useCallback((info) => {
    const resourceId = String(info?.resourceId || '')
    if (!resourceId) return
    const total = Math.max(1, Math.min(400, Number(info.pageCount || 1)))
    const ratio = Number(info.aspectRatio || 0)
    onSelectResource('metadata', resourceId, total)
    if (ratio > 0) {
      const pos = Number(info.documentPage || 1)
      const entry = resourceId + ':' + pos
      setAspects((previous) => previous[entry] === ratio
        ? previous : { ...previous, [entry]: ratio })
    }
  }, [onSelectResource])

  const handleDocumentInfo = useCallback(
    (info) => onInfo({ ...info, documentPage: page }),
    [onInfo, page],
  )

  const modifyInk = useCallback((action) => {
    setInk((previous) => {
      const state = previous[key] || emptyInk()
      const next = action(state)
      return next === state ? previous : { ...previous, [key]: next }
    })
  }, [key])
  const appendStroke = useCallback((stroke) => modifyInk(
    (state) => commitTemporaryStrokes(state, [...state.strokes, stroke]),
  ), [modifyInk])
  const erase = useCallback((next) => modifyInk(
    (state) => commitTemporaryStrokes(state, next),
  ), [modifyInk])
  const undo = useCallback(() => modifyInk(undoTemporaryStrokes), [modifyInk])
  const redo = useCallback(() => modifyInk(redoTemporaryStrokes), [modifyInk])
  const clear = useCallback(async () => {
    if (!strokes.strokes.length || !await confirmAction(
      'Clear annotations on this page? The change will be saved to Class Memory.',
    )) return
    modifyInk((state) => commitTemporaryStrokes(state, []))
  }, [strokes.strokes.length, modifyInk])
  const move = useCallback((step) => {
    if (!id) return
    setPages((previous) => ({
      ...previous,
      [id]: Math.max(1, Math.min(count, (previous[id] || 1) + step)),
    }))
  }, [id, count])
  const goToPage = useCallback((target) => {
    const next = Number(target)
    if (!id || !Number.isInteger(next) || next < 1 || next > count) return
    setPages(previous => ({...previous, [id]: next}))
  }, [id, count, setPages])
  const setViewport = useCallback((viewport) => {
    if (!id) return
    setViewports((previous) => ({
      ...previous, [id]: normalizePresentationViewport(viewport, true),
    }))
    setFits(previous => ({...previous, [id]: 'manual'}))
  }, [id])
  const fitPage = () => setFits(previous => ({...previous, [id]: 'page'}))
  const fitWidth = () => { setFits(previous => ({...previous, [id]: 'width'})); setTool('pan') }
  const zoom = (offset) => setViewport({
    ...currentViewport,
    zoom: currentViewport.zoom + offset,
  })
  const contentWidth = presentationContentWidth(aspectRatio, resourceKind)

  // Stay mounted while switching to the whiteboard: the teacher's temporary
  // per-slide annotations must not vanish merely because of a stage switch.
  if (!resource) return null
  return <section aria-label="Board teaching presentation" className={
    (active ? 'flex' : 'hidden') + ' min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
  }>
    <PresenterToolbar
      mode="resource" classroom boardDock boardActive={active} dockTarget={dockTarget} boardOptions={boardOptions} resource={resource}
      focusMode={focusMode} palmErase={palmErase} onPalmEraseChange={setPalmErase}
      resources={materials} boards={[]}
      activeId={id} activeBoardId=""
      onSelectResource={(selectedId) => onSelectResource('select', selectedId)}
      onSelectBoard={onWhiteboard}
      page={page} onGoToPage={goToPage} onPrevious={() => move(-1)} onNext={() => move(1)}
      boardName="" boardIndex={0} boardCount={0}
      onPreviousBoard={() => {}} onNextBoard={() => {}}
      onNewBoard={() => {}}
      activeTool={tool} onToolChange={setTool}
      penColor={penColor} highlightColor={highlightColor}
      penSize={penSize} highlightSize={highlightSize}
      eraserRadius={eraserRadius} onEraserRadiusChange={setEraserRadius}
      onPenColorChange={setPenColor} onHighlightColorChange={setHighlightColor}
      onPenSizeChange={setPenSize} onHighlightSizeChange={setHighlightSize}
      onUndo={undo} onRedo={redo} onClear={clear}
      canUndo={strokes.undo.length > 0 || strokes.strokes.length > 0}
      canRedo={strokes.redo.length > 0}
      viewZoom={currentViewport.zoom} maxViewZoom={BOARD_MAX_ZOOM} boardFit={fit}
      onZoomOut={() => zoom(-0.25)} onZoomIn={() => zoom(0.25)}
      onFitView={fitPage}
      onFitWidthView={fitWidth}
    />
    <main className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-[#E7EBF0]">
      <PresentationWorkspace
        viewport={currentViewport} boardPresentation onStageBounds={setStageBounds}
        onFitPage={fitPage} onFitWidth={fitWidth}
        panEnabled={tool === 'pan'}
        onViewportChange={setViewport}
        onZoomChange={(nextZoom) => setViewport({ ...currentViewport, zoom: nextZoom })}
        contentWidth={contentWidth}
        pageWidth={presentationFitPageWidth(aspectRatio, resourceKind)}
        capturePageAspect={resourceKind === 'link' ? null : aspectRatio}
        captureTargetKey={active ? captureTargetKey : ''}
        captureStrokes={ink[key]?.strokes || EMPTY_CAPTURE_STROKES}
        onSettledCapture={onSettledCapture}
        ariaLabel={resource.name + ' presentation workspace'}
        overlay={<AnnotationLayer
          key={key}
          space="workspace-v2" targetKey={key}
          tool={tool}
          color={tool === 'highlight' ? highlightColor : penColor}
          width={tool === 'highlight' ? highlightSize : penSize}
          opacity={tool === 'highlight' ? 0.32 : 0.95}
          strokes={strokes.strokes}
          eraserRadius={eraserRadius} boardTouch palmErase={palmErase} stageActive={active}
          onAddStroke={appendStroke}
          onEraseCommit={erase}
        />}
      >
        <ResourceDocumentSurface
          resourceId={id} resourceName={resource.name}
          resourceKind={resourceKind} page={page}
          previewLoader={previewLoader} pdfOwnerKey={pdfOwnerKey}
          onDocumentInfo={handleDocumentInfo} boardPresentation rasterZoom={currentViewport.zoom}
        />
      </PresentationWorkspace>
    </main>
  </section>
}
