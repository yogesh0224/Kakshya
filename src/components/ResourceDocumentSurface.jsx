import { useEffect, useMemo, useState } from 'react'
import { FileWarning, Loader2, RefreshCw } from 'lucide-react'
import { fetchResourcePreview } from '../lib/resourcePreviewApi'
import { pptxTextSizeCqw } from '../lib/pptxSlideLayout'

function pxPercent(value, total) {
  if (!total) return 0
  return (Number(value || 0) / Number(total)) * 100
}

function PptxSlide({ preview, page }) {
  const slide = preview.slides[Math.max(Math.min(page, preview.pageCount), 1) - 1]
  const width = preview.width || 12192000
  const height = preview.height || 6858000

  if (!slide) {
    return (
      <div className="grid aspect-[16/9] w-full place-items-center rounded-[10px] border border-line bg-white text-[12px] text-muted">
        Slide {page} is unavailable.
      </div>
    )
  }

  return (
    <div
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
              style={{
                ...style,
                overflow: 'hidden',
                whiteSpace: 'pre-wrap',
                lineHeight: 1.16,
                fontSize: pptxTextSizeCqw(element.fontSize),
                fontWeight: element.bold ? 700 : 400,
                fontStyle: element.italic ? 'italic' : 'normal',
                color: element.color || '#172033',
                textAlign: element.align || 'left',
              }}
            >
              {element.text}
            </div>
          )
        }

        return null
      })}
    </div>
  )
}

function PdfSurface({ preview, page }) {
  const src = preview.fileUrl + '#page=' + Math.max(page, 1) + '&zoom=page-width&toolbar=0&navpanes=0'
  const pageMeta = preview.pages[Math.max(Math.min(page, preview.pageCount), 1) - 1]
  const aspectRatio = pageMeta?.width && pageMeta?.height
    ? pageMeta.width + ' / ' + pageMeta.height
    : '0.7727 / 1'

  return (
    <div
      className="w-full overflow-hidden rounded-[10px] border border-[#DCE3EA] bg-white shadow-[0_12px_36px_rgba(16,24,40,0.10)]"
      style={{ aspectRatio }}
    >
      <iframe
        key={src}
        src={src}
        title={preview.name + ' page ' + page}
        className="h-full w-full border-0 bg-white"
      />
    </div>
  )
}

function ImageSurface({ preview, reading = false }) {
  return (
    <div className="flex w-full justify-center overflow-hidden rounded-[10px] border border-[#DCE3EA] bg-white shadow-[0_12px_36px_rgba(16,24,40,0.10)]">
      <img
        src={preview.fileUrl}
        alt={preview.name}
        className={reading ? "block h-auto w-full object-contain" : "max-h-[78vh] w-auto max-w-full object-contain"}
      />
    </div>
  )
}

function LinkSurface({ preview, name }) {
  const url = preview.sourceUrl || ''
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
            rel="noreferrer"
            className="focus-ring mt-4 inline-flex rounded-[7px] bg-brand px-3 py-2 text-[12px] font-semibold text-white hover:bg-brand-strong"
          >
            Open reference ↗
          </a>
        ) : null}
      </div>
    </div>
  )
}

export function ResourceDocumentSurface({
  resourceId,
  resourceName = 'Class resource',
  resourceKind = 'pdf',
  page = 1,
  onDocumentInfo,
  reading = false,
}) {
  const [state, setState] = useState({ loading: true, preview: null, error: '' })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    let active = true
    setState({ loading: true, preview: null, error: '' })

    fetchResourcePreview(resourceId, { refresh: retryCount > 0 }).then((result) => {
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
  }, [resourceId, retryCount])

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
  if (preview.kind === 'image') return <ImageSurface preview={preview} reading={reading} />
  if (preview.kind === 'link') return <LinkSurface preview={preview} name={resourceName} />
  return <PdfSurface preview={preview} page={resolvedPage} />
}

export default ResourceDocumentSurface
