import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getAuthSession, getAuthRevision, subscribeToAuthChanges } from '../lib/localAuth'
import { personalPdfOwner } from '../lib/protectedPdfCache'
import { FileWarning, Loader2, RefreshCw } from 'lucide-react'
import { fetchResourcePreview } from '../lib/resourcePreviewApi'
import { safeExternalHttpUrl } from '../lib/safeExternalHttpUrl'
import { pptxTextSizeCqw } from '../lib/pptxSlideLayout'

function pxPercent(value, total) {
  if (!total) return 0
  return (Number(value || 0) / Number(total)) * 100
}

// Pure rendering only: preview loading and permission checks stay outside.
const PptxSlide = memo(function PptxSlide({ preview, page }) {
  const slideRef = useRef(null)
  const slide = preview.slides[Math.max(Math.min(page, preview.pageCount), 1) - 1]
  const width = preview.width || 12192000
  const height = preview.height || 6858000

  useLayoutEffect(() => {
    const node = slideRef.current
    if (!node) return undefined
    let active = true
    const fitText = () => {
      if (!active || !node.clientWidth) return
      for (const box of node.querySelectorAll('[data-pptx-text-box]')) {
        if (!box.clientHeight || !box.clientWidth) continue
        const fits = () => box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1
        box.style.setProperty('--pptx-text-fit', '1')
        if (fits()) continue
        // Scale only this overflowing shape, never the whole slide.
        let low = 0.15, high = 1
        for (let i = 0; i < 9; i++) {
          const scale = (low + high) / 2
          box.style.setProperty('--pptx-text-fit', String(scale))
          if (fits()) low = scale
          else high = scale
        }
        box.style.setProperty('--pptx-text-fit', String(low))
      }
    }
    fitText()
    const observer = new ResizeObserver(fitText)
    observer.observe(node)
    document.fonts?.ready.then(fitText)
    return () => { active = false; observer.disconnect() }
  }, [slide, width, height])

  if (!slide) {
    return (
      <div className="grid aspect-[16/9] w-full place-items-center rounded-[10px] border border-line bg-white text-[12px] text-muted">
        Slide {page} is unavailable.
      </div>
    )
  }

  return (
    <div
      ref={slideRef}
      data-pptx-slide
      className="relative w-full overflow-hidden rounded-[10px] border border-[#DCE3EA] shadow-[0_12px_36px_rgba(16,24,40,0.10)]"
      style={{
        aspectRatio: width + ' / ' + height,
        containerType: 'inline-size',
        background: slide.background || '#FFFFFF',
      }}
    >
      {(slide.elements || []).map((element, index) => {
        const style = {
          position: 'absolute',
          left: pxPercent(element.x, width) + '%',
          top: pxPercent(element.y, height) + '%',
          width: pxPercent(element.width, width) + '%',
          height: pxPercent(element.height, height) + '%',
          transform: element.rotation ? 'rotate(' + element.rotation + 'deg)' : undefined,
          transformOrigin: 'center',
        }

        if (element.type === 'image') {
          return (
            <img
              key={'image-' + index}
              src={element.src}
              alt=""
              draggable="false"
              style={{ ...style, objectFit: 'contain' }}
            />
          )
        }

        if (element.type === 'shape') {
          const rounded =
            ['ellipse', 'roundRect', 'round1Rect', 'round2DiagRect'].includes(element.geometry)
              ? '999px'
              : '0px'
          return (
            <div
              key={'shape-' + index}
              aria-hidden="true"
              style={{
                ...style,
                background: element.fill || 'transparent',
                border: element.border && element.border !== 'transparent'
                  ? '1px solid ' + element.border
                  : 'none',
                borderRadius: rounded,
              }}
            />
          )
        }

        if (element.type === 'text') {
          return (
            <div
              key={'text-' + index}
              data-pptx-text-box
              style={{
                ...style,
                overflow: 'hidden',
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
                lineHeight: 1.16,
                fontSize: 'calc(var(--pptx-text-fit, 1) * ' + pptxTextSizeCqw(element.fontSize) + ')',
                fontWeight: element.bold ? 700 : 400,
                fontStyle: element.italic ? 'italic' : 'normal',
                color: element.color || '#172033',
                textAlign: element.align || 'left',
              }}
            >
              {Array.isArray(element.paragraphs) && element.paragraphs.length
                ? element.paragraphs.map((paragraph, paragraphIndex) => (
                  <div key={'paragraph-' + paragraphIndex} style={{
                    textAlign: paragraph.align || element.align || 'left',
                    minHeight: '1em',
                  }}>
                    {(paragraph.runs || []).map((run, runIndex) => (
                      <span key={'run-' + runIndex} style={{
                        fontSize: 'calc(var(--pptx-text-fit, 1) * ' + pptxTextSizeCqw(run.fontSize ?? element.fontSize) + ')',
                        fontWeight: run.bold == null ? (element.bold ? 700 : 400) : (run.bold ? 700 : 400),
                        fontStyle: run.italic == null ? (element.italic ? 'italic' : 'normal') : (run.italic ? 'italic' : 'normal'),
                        color: run.color || element.color || '#172033',
                      }}>{run.text}</span>
                    ))}
                  </div>
                ))
                : element.text}
            </div>
          )
        }

        return null
      })}
    </div>
  )
})

function PdfSurface({ preview, page, zoom = 1, pdfOwnerKey = '', rasterZoom = 1 }) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const pendingRenderRef = useRef(null)
  const [document, setDocument] = useState(null)
  const [revision, setRevision] = useState(0)
  const [width, setWidth] = useState(0)
  const [renderStatus, setRenderStatus] = useState({ page: 0, ready: false, error: '' })
  const [documentError, setDocumentError] = useState('')

  const pageMeta = preview.pages[Math.max(Math.min(page, preview.pageCount), 1) - 1]
  const aspectRatio = pageMeta?.width && pageMeta?.height
    ? pageMeta.width + ' / ' + pageMeta.height
    : '0.7727 / 1'

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined
    const measure = () => setWidth(Math.max(Math.round(container.clientWidth), 1))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let active = true
    setDocument(null)
    setDocumentError('')
    const userId = pdfOwnerKey
    import('../lib/pdfCanvasRenderer.js').then(async (renderer) => {
      if (!active) return null
      if (revision > 0) renderer.invalidateProtectedPdf(preview.fileUrl, userId)
      return renderer.openProtectedPdf(preview.fileUrl, userId)
    }).then((pdf) => {
      if (active && pdf) setDocument(pdf)
    }).catch(() => {
      if (active) setDocumentError('This PDF could not be rendered. Check access and try again.')
    })
    return () => { active = false }
  }, [preview.fileUrl, revision, pdfOwnerKey])

  // Invalidate old page generations before paint on navigation/resize.
  // Only the task owned by this effect may be cancelled in its cleanup.
  useLayoutEffect(() => {
    if (!document || !width) return undefined
    let active = true
    let ownedTask = null
    setRenderStatus({ page, ready: false, error: '' })
    const draw = async () => {
      const canvas = canvasRef.current
      if (!canvas) return
      try {
        const { renderProtectedPdfPage } = await import('../lib/pdfCanvasRenderer.js')
        if (!active) return
        // A resize can happen during a previous render. Cancel it and wait
        // for the PDF.js canvas lock to release before starting the next.
        const previous = pendingRenderRef.current
        if (previous) {
          previous.cancel()
          await previous.promise.catch(() => {})
        }
        if (!active) return
        const rendered = await renderProtectedPdfPage(
          document, page, canvas, width * rasterZoom,
          typeof window !== 'undefined' ? window.devicePixelRatio : 1,
          (task) => {
            ownedTask = task
            pendingRenderRef.current = task
          },
          () => active,
        )
        if (active && rendered) setRenderStatus({ page, ready: true, error: '' })
      } catch (error) {
        if (active) setRenderStatus({
          page, ready: false, error: 'This PDF page could not be drawn. Try again.',
        })
      } finally {
        if (ownedTask && pendingRenderRef.current === ownedTask) pendingRenderRef.current = null
      }
    }
    draw()
    return () => {
      active = false
      ownedTask?.cancel()
    }
  }, [document, page, width, rasterZoom])

  const ready = document && renderStatus.ready && renderStatus.page === page
  const error = documentError || renderStatus.error

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-[10px] border border-[#DCE3EA] bg-white shadow-[0_12px_36px_rgba(16,24,40,0.10)]"
      style={{ aspectRatio, width: (Math.max(0.5, Math.min(Number(zoom) || 1, 2.5)) * 100) + '%' }}
      data-pdf-page={page}
      data-pdf-state={error ? 'error' : ready ? 'ready' : 'loading'}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={preview.name + ' page ' + page}
        aria-busy={!ready}
        className="block h-full w-full bg-white"
      />
      {!ready ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-white/95 px-4">
          <div className="text-center">
            {error ? <FileWarning size={23} className="mx-auto text-attention-strong" /> :
              <Loader2 size={21} className="mx-auto animate-spin text-brand" />}
            <p className="mt-2 text-[12px] font-medium text-muted">
              {error || 'Rendering PDF page ' + page + '…'}
            </p>
            {error ? (
              <button type="button"
                className="pointer-events-auto focus-ring mt-3 rounded-[8px] border border-line bg-white px-3 py-2 text-[12px] font-semibold text-brand"
                onClick={() => setRevision((current) => current + 1)}>
                Retry PDF
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function ImageSurface({ preview, reading = false, boardPresentation = false, onImageInfo }) {
  return (
    <div className="flex w-full justify-center overflow-hidden rounded-[10px] border border-[#DCE3EA] bg-white shadow-[0_12px_36px_rgba(16,24,40,0.10)]">
      <img
        src={preview.fileUrl}
        alt={preview.name}
        onLoad={event => { const image = event.currentTarget; if (image.naturalWidth > 0 && image.naturalHeight > 0) onImageInfo?.(image.naturalWidth / image.naturalHeight) }}
        className={reading || boardPresentation ? "block h-auto w-full object-contain" : "max-h-[78vh] w-auto max-w-full object-contain"}
      />
    </div>
  )
}

function LinkSurface({ preview, name }) {
  const url = safeExternalHttpUrl(preview.sourceUrl)
  return (
    <div className="flex min-h-[360px] w-full items-center justify-center rounded-[10px] border border-[#DCE3EA] bg-white p-7 text-center shadow-[0_12px_36px_rgba(16,24,40,0.10)]">
      <div className="max-w-[520px]">
        <p className="text-[15px] font-semibold text-ink">{name || preview.name}</p>
        <p className="mt-2 text-[12px] leading-5 text-muted">
          This class moment used an external reference.
        </p>
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="focus-ring mt-4 inline-flex rounded-[7px] bg-brand px-3 py-2 text-[12px] font-semibold text-white hover:bg-brand-strong"
          >
            Open reference ↗
          </a>
        ) : (
          <p role="status" className="mt-4 text-[12px] text-muted">
            This link is unavailable. Ask the teacher to update it.
          </p>
        )}
      </div>
    </div>
  )
}

export function ResourceDocumentSurface(props) {
  const authRevision = useSyncExternalStore(subscribeToAuthChanges, getAuthRevision, getAuthRevision)
  const ownerKey = props.pdfOwnerKey || personalPdfOwner(getAuthSession(), authRevision)
  // Reset all manifest and rendered document state before painting a
  // different personal verification, board turn, or resource. A page
  // change within the same document deliberately keeps its state.
  return <ScopedResourceDocumentSurface
    key={JSON.stringify([ownerKey, props.resourceId])}
    {...props} pdfOwnerKey={ownerKey}
  />
}

function ScopedResourceDocumentSurface({
  resourceId,
  resourceName = 'Class resource',
  resourceKind = 'pdf',
  page = 1,
  onDocumentInfo,
  reading = false,
  pdfZoom = 1,
  boardPresentation = false,
  rasterZoom = 1,
  pdfOwnerKey = '',
  previewLoader = fetchResourcePreview,
}) {
  const [state, setState] = useState({ loading: true, preview: null, error: '' })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    let active = true
    setState({ loading: true, preview: null, error: '' })

    previewLoader(resourceId, { refresh: retryCount > 0 }).then((result) => {
      if (!active) return
      if (!result.ok || !result.preview) {
        setState({
          loading: false,
          preview: null,
          error: result.error || 'Document preview unavailable.',
        })
        return
      }

      setState({ loading: false, preview: result.preview, error: '' })
    })

    return () => {
      active = false
    }
  }, [resourceId, retryCount, previewLoader])

  const info = useMemo(() => {
    if (!state.preview) return null
    const resolvedPage = Math.max(
      Math.min(Number(page || 1), state.preview.pageCount || 1),
      1,
    )
    const pageMeta = state.preview.pages?.[resolvedPage - 1]
    const width = Number(
      pageMeta?.width ||
      state.preview.width ||
      (state.preview.kind === 'pptx' ? 12192000 : 0),
    )
    const height = Number(
      pageMeta?.height ||
      state.preview.height ||
      (state.preview.kind === 'pptx' ? 6858000 : 0),
    )

    return {
      resourceId,
      page: resolvedPage,
      kind: state.preview.kind || resourceKind,
      pageCount: state.preview.pageCount || 1,
      aspectRatio: width > 0 && height > 0 ? width / height : null,
    }
  }, [page, resourceId, resourceKind, state.preview])

  useEffect(() => {
    if (info) onDocumentInfo?.(info)
  }, [info, onDocumentInfo])

  if (state.loading) {
    return (
      <div className="grid min-h-[320px] w-full place-items-center rounded-[10px] border border-[#DCE3EA] bg-white">
        <div className="text-center">
          <Loader2 size={22} className="mx-auto animate-spin text-brand" />
          <p className="mt-2 text-[12px] font-medium text-muted">Loading {resourceName}…</p>
        </div>
      </div>
    )
  }

  if (!state.preview) {
    return (
      <div className="relative z-30 pointer-events-auto grid min-h-[320px] w-full place-items-center rounded-[10px] border border-dashed border-line bg-white px-6 text-center">
        <div>
          <FileWarning size={24} className="mx-auto text-attention-strong" />
          <p className="mt-3 text-[13px] font-semibold text-ink">Document preview unavailable</p>
          <p role="alert" className="mt-1 max-w-[480px] text-[12px] leading-5 text-muted">{state.error}</p>
          <button type="button" onClick={() => setRetryCount((count) => count + 1)}
            className="focus-ring mx-auto mt-4 inline-flex min-h-10 items-center gap-2 rounded-[8px] border border-line bg-white px-4 text-[12px] font-semibold text-brand hover:bg-brand-soft">
            <RefreshCw size={15} aria-hidden="true" /> Retry document preview
          </button>
        </div>
      </div>
    )
  }

  const preview = state.preview
  const resolvedPage = Math.max(Math.min(Number(page || 1), preview.pageCount || 1), 1)

  if (preview.kind === 'pptx') return <PptxSlide preview={preview} page={resolvedPage} />
  if (preview.kind === 'image') return <ImageSurface preview={preview} reading={reading} boardPresentation={boardPresentation} onImageInfo={aspectRatio => onDocumentInfo?.({resourceId,page:resolvedPage,kind:'image',pageCount:1,aspectRatio})} />
  if (preview.kind === 'link') return <LinkSurface preview={preview} name={resourceName} />
  return <PdfSurface preview={preview} page={resolvedPage} zoom={pdfZoom} pdfOwnerKey={pdfOwnerKey} rasterZoom={rasterZoom} />
}

export default ResourceDocumentSurface
