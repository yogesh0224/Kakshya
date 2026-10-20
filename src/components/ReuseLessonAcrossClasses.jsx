import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Copy, Layers, Loader2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import {
  copyLessonMaterialsToClass,
  fetchLessonReuseDestinations,
  fetchLessonReusePreview,
} from '../lib/lessonReuseApi'

export function ReuseLessonAcrossClasses({ sourceClassId, memoryId }) {
  const navigate = useNavigate()
  const inFlight = useRef(false)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [classes, setClasses] = useState([])
  const [targetId, setTargetId] = useState('')
  const [share, setShare] = useState(false)
  const [previewState, setPreviewState] = useState({ key: '', loading: false, preview: null, error: '' })
  const [error, setError] = useState('')
  const [copiedButUnverified, setCopiedButUnverified] = useState(false)

  useEffect(() => {
    if (!open || !sourceClassId || !memoryId) return undefined
    let active = true
    setLoading(true)
    setError('')
    setCopiedButUnverified(false)
    fetchLessonReuseDestinations(sourceClassId).then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) { setError(result.error); return }
      setClasses(result.classes)
      setTargetId((current) =>
        result.classes.some((item) => item.id === current)
          ? current : result.classes[0]?.id || '')
    })
    return () => { active = false }
  }, [open, sourceClassId, memoryId])

  const previewKey = [memoryId, targetId, share ? 'class-visible' : 'teacher-private'].join(':')
  useEffect(() => {
    if (!open || !targetId || loading || copiedButUnverified) return undefined
    let active = true
    setPreviewState({ key: previewKey, loading: true, preview: null, error: '' })
    fetchLessonReusePreview({ memoryId, targetClassId: targetId, shareWithStudents: share })
      .then((result) => {
        if (!active) return
        setPreviewState({
          key: previewKey,
          loading: false,
          preview: result.ok ? result.preview : null,
          error: result.ok ? '' : result.error,
        })
      })
    return () => { active = false }
  }, [open, memoryId, targetId, share, loading, previewKey, copiedButUnverified])

  const chosenClass = classes.find((item) => item.id === targetId)
  const previewReady = !loading && previewState.key === previewKey &&
    !previewState.loading && Boolean(previewState.preview) && !copiedButUnverified
  const preview = previewReady ? previewState.preview : null
  const copyableCount = Number(preview?.created_count || 0)
  const existingCount = Number(preview?.existing_count || 0)
  const skippedCount = Number(preview?.skipped_count || 0)
  const visibilityLabel = share ? 'Shared with enrolled students' : 'Private to teachers'

  async function reuse() {
    if (inFlight.current || !previewReady || (!copyableCount && !existingCount)) return
    if (!window.confirm(
      'Copy ' + copyableCount + ' material(s) into ' + chosenClass.name + '? ' +
      visibilityLabel + ' for newly copied materials. ' +
      existingCount + ' existing destination material(s) keep their current access.',
    )) return
    inFlight.current = true
    setSaving(true)
    setError('')
    try {
      const result = await copyLessonMaterialsToClass({
        memoryId, targetClassId: targetId, shareWithStudents: share,
      })
      if (!result.ok) {
        setError(result.error)
        if (result.copied) setCopiedButUnverified(true)
        return
      }
      if (!result.result.resource_ids.length) {
        setError('No reusable materials were returned. Source assets may be unavailable.')
        return
      }
      navigate('/classes/' + targetId + '/start', {
        state: { lessonReuse: result.lessonReuse },
      })
    } catch {
      setError('Could not complete the copy. Check the destination before trying again.')
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <div className="w-full">
      <button type="button" onClick={() => setOpen((value) => !value)}
        aria-expanded={open} aria-controls="lesson-reuse-setup"
        className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-ink hover:bg-subtle">
        <Copy size={15} aria-hidden="true" />
        {open ? 'Close reuse setup' : 'Reuse in another class'}
      </button>

      {open ? (
        <section id="lesson-reuse-setup" aria-label="Reuse materials in another class"
          className="mt-3 max-w-[640px] rounded-[12px] border border-line bg-[#FAFBFD] p-4">
          <div className="flex items-start gap-2">
            <Layers size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <div>
              <h3 className="text-[13px] font-semibold text-ink">Copy references into another class</h3>
              <p className="mt-1 ui-body-sm text-muted">
                Teacher-owned files and links can be reused. Original Class Memory,
                annotations, whiteboards and student permissions never move.
                Starting teaching creates a separate lesson in the destination.
              </p>
            </div>
          </div>

          {loading ? <p role="status" className="mt-3 ui-body-sm text-muted">
            <Loader2 size={14} className="mr-1 inline animate-spin" aria-hidden="true" />
            Checking teaching classes…
          </p> : classes.length ? (
            <>
              <label className="mt-3 block ui-field-label" htmlFor="reuse-destination-class">
                Destination class
              </label>
              <select id="reuse-destination-class" value={targetId}
                onChange={(event) => { setTargetId(event.target.value); setError('') }}
                disabled={saving} className="focus-ring mt-1 min-h-10 w-full rounded-[8px] border border-line bg-white px-3 text-[13px]">
                {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>

              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[12px] text-ink">
                <input type="checkbox" checked={share}
                  onChange={(event) => { setShare(event.target.checked); setError('') }}
                  disabled={saving} className="focus-ring mt-1 h-4 w-4" />
                <span>
                  Share newly copied materials with students.
                  <span className="mt-1 block text-muted">
                    Off by default: teacher-private. Existing destination materials
                    retain their original visibility even if you switch this option.
                  </span>
                </span>
              </label>
              <div className="mt-4 rounded-control border border-line bg-white p-3">
                <p className="ui-label text-ink">Copy preview · {chosenClass?.name}</p>
                <p className="mt-0.5 ui-body-sm text-muted">
                  New copies: {visibilityLabel}. Original lesson and destination history stay unchanged.
                </p>
                {!previewReady ? (
                  <p role={previewState.error ? 'alert' : 'status'} className="mt-2 ui-body-sm text-muted">
                    {previewState.key === previewKey && previewState.error
                      ? previewState.error
                      : 'Checking ownership and existing destination materials…'}
                  </p>
                ) : (
                  <>
                    <p role="status" className="mt-2 ui-body-sm font-semibold text-ink">
                      {copyableCount} to copy · {existingCount} already present · {skippedCount} skipped
                    </p>
                    {preview.resources.length ? (
                      <ul className="mt-2 space-y-1 text-[12px] text-ink">
                        {preview.resources.map((material) => (
                          <li key={material.source_resource_id} className="flex flex-wrap justify-between gap-2">
                            <span>{material.name}</span>
                            <span className="font-semibold text-muted">
                              {material.action === 'will-copy' ? 'Will copy · ' + visibilityLabel
                                : 'Already present · ' + (material.visibility === 'class-visible' ? 'Shared' : 'Not shared')}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {preview.skipped_items.length ? (
                      <div className="mt-3 border-t border-line pt-2 text-[12px] text-attention-strong">
                        <p className="font-semibold">{skippedCount} material(s) will be skipped:</p>
                        <ul className="mt-1 list-inside list-disc space-y-1">
                          {preview.skipped_items.map((skipped) => (
                            <li key={skipped.source_resource_id}>
                              {skipped.name || 'Unavailable or unowned source file'} — {skipped.reason}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-1">Skipped files and original handwriting will not be copied.</p>
                      </div>
                    ) : null}
                  </>
                )}
              </div>
              {copiedButUnverified ? <Link to={'/classes/' + targetId + '/resources'}
                className="focus-ring mt-3 inline-block ui-body-sm font-semibold text-brand underline">
                Open destination materials to verify copy
              </Link> : null}
              <button type="button" onClick={() => { void reuse() }}
                disabled={saving || !previewReady || (!copyableCount && !existingCount)}
                className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-[8px] bg-brand px-4 text-[12px] font-semibold text-white disabled:opacity-50"
                aria-busy={saving}>
                {saving ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
                {saving ? 'Copying materials…' : 'Confirm copy and prepare class'}
              </button>
            </>
          ) : !error ? (
            <p className="mt-3 ui-body-sm text-muted">
              There are no other active teaching classes. Create a destination class first.
            </p>
          ) : null}
          {error ? <p role="alert" className="mt-3 ui-body-sm font-semibold text-danger">{error}</p> : null}
        </section>
      ) : null}
    </div>
  )
}
