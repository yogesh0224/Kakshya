import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ArrowUp,
  ArrowDown,
} from 'lucide-react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import ResourceGlyph from '../components/ResourceGlyph'
import WorkspaceShell from '../components/WorkspaceShell'
import { classesPage } from '../data/classesPage'
import { getLatestClassSession } from '../lib/localSessions'
import { getPreferences } from '../lib/localSettings'
import { getAuthSession } from '../lib/localAuth'
import { recordTeachingSessionStarted } from '../lib/localTeachingAccess'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { hydrateClassResources } from '../lib/classResourcesApi'
import { subscribeToClassResourceChanges } from '../lib/localClassResources'
import { isResourceEligibleForClassMemory } from '../lib/classMemoryContext'
import { getTeachingMode, isTeachingModeAvailable } from '../lib/teachingSessionMode'
import { startServerTeachingSession } from '../lib/teachingApi'
import { resolveLessonReuseSelection, moveSelectedLessonResource } from '../lib/lessonReuse'

import './WorkspaceHome.css'
import '../styles/LivePreflight.css'

function ResourceRow({ item, checked, onToggle, disabled }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={checked}
      disabled={disabled}
      className="prep-resource"
    >
      <ResourceGlyph type={item.type?.toLowerCase()} compact />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-semibold text-ink">{item.name}</span>
        <span className="mt-0.5 block truncate ui-meta text-muted">{item.type}{item.context && ' · ' + item.context}</span>
        {!item.memoryEligible ? (
          <span className="mt-1 block ui-meta font-semibold text-attention-strong">Not saved to Class Memory</span>
        ) : null}
      </span>
      <span className="prep-check" aria-hidden="true">
        <Check size={14} strokeWidth={2.4} />
      </span>
    </button>
  )
}

function StartSummary({
  teachingMode,
  providerReady,
  startError,
  children,
  selectedCount,
  excludedCount,
  phase,
  resourcesVerified,
  blockedClass,
  onEnter,
}) {
  const mode = getTeachingMode(teachingMode)
  const blocked = blockedClass || !isTeachingModeAvailable(teachingMode) ||
    (mode.requiresLiveConnection && !providerReady)
  const joining = phase === 'joining'
  const canEnter = !blocked && resourcesVerified && phase === 'preflight'

  return (
    <section className="prep-panel prep-summary" aria-label="Lesson summary">
      <h2>{blocked ? 'Teaching unavailable' : !resourcesVerified ? 'Lesson setup' : 'Ready to teach'}</h2>
      {blocked ? (
        <p role="alert" className="text-attention-strong">
          {blockedClass ? 'This class is paused or archived.' : 'This teaching mode is unavailable.'}
        </p>
      ) : resourcesVerified ? (
        <>
          <div aria-live="polite" className="prep-preview">
            {selectedCount ? children : <p>No materials selected — start directly on a whiteboard.</p>}
          </div>
          <p className="text-muted">Teaching on this device · no PIN needed</p>
          <p className={excludedCount ? 'text-attention-strong' : 'text-muted'}>
            {excludedCount
              ? excludedCount + (excludedCount === 1 ? ' material won’t' : ' materials won’t') + ' be saved to Class Memory.'
              : 'Class Memory saves this lesson when it ends.'}
          </p>
        </>
      ) : null}
      {startError && <p role="alert" className="text-danger">{startError}</p>}
      <button type="button" disabled={!canEnter} onClick={onEnter} aria-busy={joining}
        className="prep-start">
        {joining ? 'Opening teaching desk…' : 'Start teaching'}
      </button>
    </section>
  )
}

function LivePreflightPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const session = getAuthSession()
  const [, setResourceRevision] = useState(0)
  const [resourcesLoading, setResourcesLoading] = useState(false)
  const [resourcesError, setResourcesError] = useState('')
  const [verifiedClassId, setVerifiedClassId] = useState('')
  const [resourceRetry, setResourceRetry] = useState(0)
  const startLock = useRef(false)
  const item = resolveClassWorkspace(classId)

  useEffect(() => {
    let active = true
    const unsubscribe = subscribeToClassResourceChanges(() => {
      if (active) setResourceRevision((value) => value + 1)
    })

    if (item.serverBacked) {
      setResourcesLoading(true)
      setResourcesError('')
      setVerifiedClassId('')
      hydrateClassResources(classId).then((result) => {
        if (!active) return
        setResourcesLoading(false)
        setResourcesError(result.ok ? '' : result.error || 'Could not verify available class resources.')
        setVerifiedClassId(result.ok ? classId : '')
      })
    }

    return () => {
      active = false
      unsubscribe()
    }
  }, [classId, item.serverBacked, resourceRetry])
  const liveDefaults = useMemo(() => getPreferences('account').live, [])
  const latestSession = useMemo(() => getLatestClassSession(classId), [classId])
  const classSummary = useMemo(
    () => classesPage.classes.find((entry) => entry.id === classId),
    [classId],
  )

  const providerInitiallyReady = classSummary?.state !== 'setup'
  // Never prepare or preselect materials from stale account-scoped browser
  // cache before Django has confirmed this teacher's ownership.
  const resourcesVerified = !item.serverBacked ||
    (verifiedClassId === classId && !resourcesLoading && !resourcesError)
  const resources = useMemo(
    () => {
      const verifiedMaterials = resourcesVerified ? (item.resources || []) : []
      return verifiedMaterials.map((resource) => {
        const savedPosition = latestSession?.resourcePositions?.[resource.id]
        const isLastResource = latestSession?.lastResourceId === resource.id
        const type = resource.type === 'slides' ? 'Slides' : resource.type === 'image' ? 'Image' : resource.type === 'link' ? 'Link' : 'PDF'

        return {
          id: resource.id,
          name: resource.name,
          type,
          memoryEligible: isResourceEligibleForClassMemory(resource),
          context:
            savedPosition && resource.type !== 'image'
              ? 'Resume at ' + (resource.type === 'slides' ? 'slide ' : 'page ') + savedPosition
              : isLastResource
                ? 'Used in your last class'
                : '',
        }
      })
    },
    [item.resources, latestSession, resourcesVerified],
  )

  // Do not restore previously selected remote modes into a new session.
  // Older Online/Hybrid session records remain available for historical viewing.
  const teachingMode = 'classroom'
  const [providerReady] = useState(providerInitiallyReady)
  const [microphone] = useState(liveDefaults.microphoneOn)
  const [camera] = useState(liveDefaults.cameraOn)
  const [, setMediaError] = useState('')
  const streamRef = useRef(null)
  const videoPreviewRef = useRef(null)
  const resourceIdsKey = resources.map((resource) => resource.id).join('|')
  // Only IDs belonging to this class may be reused. No strokes, boards or
  // snapshots are carried into the new session from navigation state.
  const reuseSelection = resolveLessonReuseSelection(
    location.state?.lessonReuse, classId, resources,
  )
  // Keep the current reuse suggestion authoritative through asynchronous
  // Django hydration until the teacher explicitly edits the selection.
  // A one-shot initialized flag could lock in zero selections when a stale
  // local snapshot arrived before the verified server resources.
  const selectionEditedRef = useRef(false)
  const selectionContextRef = useRef(classId + ':' + (reuseSelection?.memoryId || ''))
  // Remote class materials often arrive after the first render. Apply
  // initial defaults once when verified resources arrive, but never
  // automatically reselect items after a teacher deliberately unchecks all.
  const defaultSelectionInitializedRef = useRef(resources.length > 0)

  useEffect(() => {
    if (teachingMode === 'classroom') {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = null
      }
      return undefined
    }

    let active = true

    async function syncMedia() {
      if (!camera && !microphone) {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop())
          streamRef.current = null
        }
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = null
        }
        setMediaError('')
        return
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Media devices are not supported in this browser.')
        return
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: camera ? { width: { ideal: 640 }, height: { ideal: 360 } } : false,
          audio: microphone,
        })

        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }

        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop())
        }
        streamRef.current = stream

        if (videoPreviewRef.current && camera) {
          videoPreviewRef.current.srcObject = stream
        }
        setMediaError('')
      } catch (err) {
        if (!active) return
        console.warn('Preflight media stream warning:', err)
        if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
          setMediaError('Camera or microphone permission was blocked in browser settings.')
        } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
          setMediaError('No camera or microphone device was detected on your computer.')
        } else {
          setMediaError('Could not start media: ' + (err.message || 'Device unavailable'))
        }
      }
    }

    syncMedia()

    return () => {
      active = false
    }
  }, [teachingMode, camera, microphone])

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }
    }
  }, [])

  const [selectedResources, setSelectedResources] = useState(() => {
    if (reuseSelection) return reuseSelection.selectedIds
    const availableIds = new Set(resources.map((resource) => resource.id))
    const previous = (latestSession?.usedResourceIds || []).filter((resourceId) => availableIds.has(resourceId))
    return previous.length ? previous : resources.map((resource) => resource.id)
  })

  useEffect(() => {
    const selectionContext = classId + ':' + (reuseSelection?.memoryId || '')
    if (selectionContextRef.current !== selectionContext) {
      selectionContextRef.current = selectionContext
      selectionEditedRef.current = false
    }
    if (!resources.length) return

    setSelectedResources((current) => {
      const availableIds = new Set(resources.map((resource) => resource.id))
      const retained = current.filter((resourceId) => availableIds.has(resourceId))
      if (reuseSelection) {
        // Revalidate the proposed order whenever Django's authorized resource
        // set changes. Never let an early empty selection masquerade as the
        // teacher's choice; once edited, keep the teacher's exact choices.
        if (!selectionEditedRef.current) return reuseSelection.selectedIds
        return retained
      }
      if (!defaultSelectionInitializedRef.current) {
        defaultSelectionInitializedRef.current = true
        const previous = (latestSession?.usedResourceIds || []).filter((resourceId) =>
          availableIds.has(resourceId),
        )
        return previous.length ? previous : resources.map((resource) => resource.id)
      }
      if (
        retained.length === current.length &&
        retained.every((resourceId, index) => resourceId === current[index])
      ) {
        return current
      }
      if (retained.length) return retained

      const previous = (latestSession?.usedResourceIds || []).filter((resourceId) =>
        availableIds.has(resourceId),
      )
      return previous.length ? previous : resources.map((resource) => resource.id)
    })
  }, [resourceIdsKey, latestSession?.id, reuseSelection?.memoryId])

  const [phase, setPhase] = useState('preflight')
  const [startError, setStartError] = useState('')

  // Django can finish verifying class resources just before the selection
  // synchronization effect commits. Never launch an unintended whiteboard-only
  // lesson in that render gap. Preserve an *explicit* deselect-all by honoring
  // selectionEditedRef, and preserve Class Memory's proposed reuse order.
  const effectiveSelectedResources =
    !selectionEditedRef.current && resourcesVerified && resources.length &&
    !selectedResources.length
      ? (reuseSelection ? reuseSelection.selectedIds : resources.map((resource) => resource.id))
      : selectedResources
  const selectedInOrder = effectiveSelectedResources
    .map((id) => resources.find((resource) => resource.id === id))
    .filter(Boolean)
  const selectedMemoryExcludedCount = resources.filter(
    (resource) => effectiveSelectedResources.includes(resource.id) && !resource.memoryEligible,
  ).length

  const mode = getTeachingMode(teachingMode)
  const blockedClass = Boolean(item.operationalStatus &&
    item.operationalStatus !== 'active')
  const continueFrom = latestSession
    ? latestSession.lastResourceName +
      (latestSession.lastPosition
        ? ' · ' +
          (resources.find((resource) => resource.id === latestSession.lastResourceId)?.type === 'Slides'
            ? 'slide '
            : 'page ') +
          latestSession.lastPosition
        : '')
    : item.nextClass?.lastTaught || ''

  function toggleAllResources() {
    selectionEditedRef.current = true
    setSelectedResources(selectedInOrder.length ? [] : resources.map(resource => resource.id))
  }

  function toggleResource(resourceId) {
    const initialFallback = effectiveSelectedResources
    const wasEdited = selectionEditedRef.current
    selectionEditedRef.current = true
    setSelectedResources((current) => {
      // If the first click lands during the verification/effect boundary,
      // toggle the *visible* selection, not an invisible empty draft.
      const source = !wasEdited && !current.length ? initialFallback : current
      return source.includes(resourceId)
        ? source.filter((id) => id !== resourceId)
        : [...source, resourceId]
    })
  }

  function moveResource(resourceId, direction) {
    const initialFallback = effectiveSelectedResources
    const wasEdited = selectionEditedRef.current
    selectionEditedRef.current = true
    setSelectedResources((current) => {
      const source = !wasEdited && !current.length ? initialFallback : current
      return moveSelectedLessonResource(source, resourceId, direction)
    })
  }

  async function enterClass() {
    if (startLock.current || phase !== 'preflight') return
    if (blockedClass) { setStartError('This class is paused or archived. Return to your class overview.'); return }
    if (!resourcesVerified) { setStartError('Class materials are not verified yet. Retry loading resources.'); return }
    if (!isTeachingModeAvailable(teachingMode)) {
      setStartError('Online and Hybrid teaching are coming soon. Choose In classroom.')
      return
    }
    if (mode.requiresLiveConnection && !providerReady) return

    // Clean up preflight media streams before switching views
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    startLock.current = true
    setStartError('')
    setPhase('joining')

    try {
    let serverSession = null
    if (item.serverBacked) {
      const started = await startServerTeachingSession(item.id, teachingMode)
      if (!started.ok || !started.session) {
        setStartError(started.error || 'Kakshya could not start this teaching session.')
        setPhase('preflight')
        return
      }
      // Reusing Class Memory must create a *new* record; Django can otherwise
      // return an existing active session with HTTP 200. Never mix their work.
      if (reuseSelection && started.resumed) {
        setStartError('A teaching session is still active. End it before starting a new lesson from Class Memory.')
        setPhase('preflight')
        return
      }
      // Django may resume an existing Online/Hybrid session regardless of the
      // requested mode. Never relabel that remote session as an in-person class.
      if (started.session.teachingMode !== 'classroom') {
        setStartError('An Online or Hybrid session is still active. End that session before starting a new in-person class.')
        setPhase('preflight')
        return
      }
      serverSession = started.session
    }

    const teachingSession = recordTeachingSessionStarted(
      session?.userId,
      item.id,
      teachingMode,
      serverSession,
    )
    if (!teachingSession.ok) {
      setStartError(teachingSession.error || 'Teaching session is not available for this account.')
      setPhase('preflight')
      return
    }

    navigate('/classes/' + item.id + '/live', {
      state: {
        teachingMode,
        microphone: teachingMode === 'classroom' ? false : microphone,
        camera: teachingMode === 'classroom' ? false : camera,
        resources: effectiveSelectedResources,
        liveSessionId: teachingSession.access.activeSession?.id || '',
        serverBacked: Boolean(serverSession),
      },
    })
    } catch {
      setStartError('Teaching could not start. Check your connection and try again.')
      setPhase('preflight')
    } finally {
      startLock.current = false
    }
  }

  return (
    <WorkspaceShell mode="home" hideClassShortcuts>
      <div className="lesson-prep ui-container-standard ui-page">
        <header>
          <Link to={'/classes/' + item.id} className="prep-back">
            <ArrowLeft size={16} aria-hidden="true" /> {item.name}
          </Link>
          <h1 className="ui-page-title text-ink">Prepare lesson</h1>
          {resourcesVerified && reuseSelection ? (
            <div role="status" className="prep-history">
              <p>New lesson, clean annotations · {reuseSelection.selectedIds.length} of {reuseSelection.requestedCount} materials available</p>
              {reuseSelection.unavailableCount > 0 && (
                <p className="text-attention-strong">Some materials from the previous lesson are unavailable.</p>
              )}
            </div>
          ) : resourcesVerified && continueFrom ? (
            <p className="prep-history">Last taught · {continueFrom}</p>
          ) : null}
        </header>

        <div className="prep-layout">
          <section className="prep-panel" aria-labelledby="prep-heading">
            <div className="prep-heading">
              <h2 id="prep-heading">Teaching materials</h2>
              <Link to={'/classes/' + item.id + '/resources'}>Manage materials</Link>
            </div>
            {resourcesVerified && <p className={resources.length ? 'prep-count' : 'sr-only'} role="status">
              {selectedInOrder.length} selected
              {resources.length > 1 && (
                <button type="button" disabled={phase !== 'preflight'} onClick={toggleAllResources}>
                  {selectedInOrder.length ? 'Clear selection' : 'Select all'}
                </button>
              )}
            </p>}
            {!resourcesVerified ? (
              resourcesError ? (
                <div role="alert" className="prep-message text-danger">
                  <p>{resourcesError}</p>
                  <button type="button" onClick={() => setResourceRetry(value => value + 1)}>
                    Retry class materials
                  </button>
                </div>
              ) : <p role="status" className="prep-message text-muted">Checking class materials before teaching…</p>
            ) : resources.length ? (
              <div className="prep-list">
                {resources.map(resource => (
                  <ResourceRow key={resource.id} item={resource}
                    checked={effectiveSelectedResources.includes(resource.id)}
                    disabled={phase !== 'preflight'}
                    onToggle={() => toggleResource(resource.id)} />
                ))}
              </div>
            ) : (
              <p className="prep-message text-muted">No materials attached</p>
            )}
            {resourcesVerified && selectedInOrder.length > 1 ? (
              <details className="group border-t border-line px-5 py-3">
                <summary className="focus-ring flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-md text-left [&::-webkit-details-marker]:hidden">
                  <span className="text-sm font-semibold text-ink">Teaching material order</span>
                  <ArrowDown size={16} aria-hidden="true" className="shrink-0 text-brand group-open:rotate-180" />
                </summary>
                <ol aria-label="Selected material teaching order" className="mt-3 space-y-2">
                  {selectedInOrder.map((resource, index) => (
                    <li key={resource.id} className="flex min-w-0 items-center gap-2 rounded-[8px] border border-line bg-white px-3 py-2">
                      <span className="w-6 shrink-0 text-center text-[12px] font-semibold text-brand">{index + 1}</span>
                      <span className="min-w-0 flex-1 break-words text-[13px] font-medium text-ink">{resource.name}</span>
                      <button type="button" onClick={() => moveResource(resource.id, 'up')}
                        disabled={phase !== 'preflight' || index === 0} aria-label={'Move ' + resource.name + ' earlier'}
                        className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-line text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-35">
                        <ArrowUp size={15} aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => moveResource(resource.id, 'down')}
                        disabled={phase !== 'preflight' || index === selectedInOrder.length - 1} aria-label={'Move ' + resource.name + ' later'}
                        className="focus-ring grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-line text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-35">
                        <ArrowDown size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </section>

          <StartSummary
            teachingMode={teachingMode}
            providerReady={providerReady}
            selectedCount={selectedInOrder.length}
            excludedCount={selectedMemoryExcludedCount}
            phase={phase}
            resourcesVerified={resourcesVerified}
            blockedClass={blockedClass}
            startError={startError}
            onEnter={enterClass}
          >
            {selectedInOrder.length > 1 ? (
              <p title={selectedInOrder.map(resource => resource.name).join(' → ')}>
                Teaching order: {selectedInOrder[0].name} → {selectedInOrder[1].name}
                {selectedInOrder.length > 2 ? ' → +' + (selectedInOrder.length - 2) + ' more' : ''}
              </p>
            ) : selectedInOrder.length === 1 ? (
              <p>Start with: {selectedInOrder[0].name}</p>
            ) : null}
          </StartSummary>
        </div>
      </div>
    </WorkspaceShell>
  )
}

export default LivePreflightPage
