import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Copy, Layers, Loader2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  copyLessonMaterialsToClass,
  fetchLessonReuseDestinations,
} from '../lib/lessonReuseApi'

export function ReuseLessonAcrossClasses({ sourceClassId, memoryId }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [classes, setClasses] = useState([])
  const [targetId, setTargetId] = useState('')
  const [share, setShare] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const submitLock = useRef(false)

  useEffect(() => {
    if (!open || !sourceClassId || !memoryId) return undefined
    let active = true
    setLoading(true)
    setError('')
    fetchLessonReuseDestinations(sourceClassId).then((result) => {
      if (!active) return
      setLoading(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setClasses(result.classes)
      setTargetId((previous) =>
        result.classes.some((item) => item.id === previous)
          ? previous
          : (result.classes[0]?.id || ''))
    })
    return () => { active = false }
  }, [open, sourceClassId, memoryId])

  async function reuse() {
    if (submitLock.current || saving || !targetId) return
    submitLock.current = true
    setSaving(true)
    setError('')
    let result
    try {
      result = await copyLessonMaterialsToClass({
        memoryId,
        targetClassId: targetId,
        shareWithStudents: share,
      })
    } catch {
      result = { ok: false, error: 'Unable to reach Kakshya. Check the connection before retrying.' }
    } finally {
      submitLock.current = false
      setSaving(false)
    }
    if (!result.ok) {
      setError(result.error)
      return
    }
    setNotice('Django confirmed ' + result.result.resource_ids.length + ' destination material references.')
    if (!result.result.resource_ids.length) {
      setError(
        'No materials could be copied. The source files may be unavailable or belong to a different teacher.',
      )
      return
    }
    navigate('/classes/' + targetId + '/start', {
      state: { lessonReuse: result.lessonReuse },
    })
  }

  return (
    <div className="w-full">
      <button type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="ui-control ui-control-md ui-button focus-ring border-line bg-white text-ink hover:bg-subtle">
        <Copy size={15} aria-hidden="true" />
        {open ? 'Close reuse setup' : 'Reuse in another class'}
      </button>
      {open ? (
        <section aria-label="Reuse materials in another class"
          className="mt-3 max-w-[640px] rounded-[12px] border border-line bg-[#FAFBFD] p-4">
          <div className="flex items-start gap-2">
            <Layers size={17} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <div>
              <p className="text-[13px] font-semibold text-ink">Prepare another batch</p>
              <p className="mt-1 text-[12px] leading-5 text-muted">
                Attach this lesson's files and reference links to a different class you teach.
                Previous handwriting, whiteboards and Class Memory stay in this class. This copies material references only; it does not copy annotations or grant students access by default.
              </p>
            </div>
          </div>
          {loading ? (
            <p role="status" className="mt-3 flex items-center gap-2 text-[12px] text-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden="true" /> Loading your classes…
            </p>
          ) : classes.length ? (
            <>
              <label className="mt-3 block text-[12px] font-semibold text-ink" htmlFor="reuse-destination-class">
                Destination class
              </label>
              <select id="reuse-destination-class" value={targetId}
                onChange={(event) => setTargetId(event.target.value)}
                disabled={saving}
                className="focus-ring mt-1 min-h-10 w-full rounded-[8px] border border-line bg-white px-3 text-[13px] text-ink">
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
              <p role="status" className="mt-3 rounded-control bg-brand-soft px-3 py-2 text-[12px] text-brand">
                Destination: {classes.find((entry) => entry.id === targetId)?.name || 'Select a class'}.
                New material references: {share ? 'visible to enrolled students' : 'teacher-private'}.
                Already-attached files retain their existing visibility. Unavailable or unauthorized source materials are skipped by Django.
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-[12px] leading-5 text-ink">
                <input type="checkbox" checked={share}
                  onChange={(event) => setShare(event.target.checked)}
                  disabled={saving} className="focus-ring mt-1 h-4 w-4" />
                <span>
                  Make copied materials visible to students in that class.
                  <span className="mt-0.5 block text-muted">
                    Off by default: materials remain teacher-private. Existing destination materials keep their visibility.
                  </span>
                </span>
              </label>
              <button type="button" onClick={reuse} disabled={saving || loading || !targetId}
                aria-busy={saving}
                className="focus-ring mt-4 inline-flex min-h-10 items-center gap-2 rounded-[8px] bg-brand px-4 text-[12px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}
                {saving ? 'Preparing destination…' : 'Copy materials and prepare class'}
              </button>
            </>
          ) : !error ? (
            <p className="mt-3 text-[12px] text-muted">
              You do not have another active class yet. Create one to reuse these materials.
            </p>
          ) : null}
          {notice ? <p role="status" className="mt-3 text-[12px] font-semibold text-brand">{notice}</p> : null}
          {error ? <p role="alert" className="mt-3 text-[12px] font-semibold text-danger">{error}</p> : null}
        </section>
      ) : null}
    </div>
  )
}
