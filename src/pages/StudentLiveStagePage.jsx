import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Hand,
  Laptop,
  MessageCircleQuestion,
  Mic,
  Send,
  Video,
  X,
} from 'lucide-react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getStudentClass } from '../data/studentExperience'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import { PresentationWorkspace, presentationContentWidth } from '../components/PresentationWorkspace'
import { getAuthSession } from '../lib/localAuth'
import {
  addLiveQuestion,
  getLiveRoomState,
  isLiveRoomStateEqual,
  removeLiveParticipantSignal,
  subscribeToLiveRoomState,
  updateLiveParticipantSignal,
} from '../lib/localLiveRoom'
import { getTeachingMode, isClassroomTeaching } from '../lib/teachingSessionMode'
import { annotationStrokeStyle } from '../lib/annotationStyles'
import { inkStrokePath } from '../lib/inkStroke'
import { followableLessonId } from '../lib/studentClassStatus'
import { fetchActiveTeachingSession, liveRoomStateFromServerSession } from '../lib/teachingApi'
import { recordClassroomTiming } from '../lib/classroomPerformance'
import { getOrCreateLiveAudioMesh, destroyLiveAudioMesh } from '../lib/liveAudioMesh'

function ResourceFollowStage({
  resource,
  page,
  workspaceOverlay,
  legacyStrokes,
  viewport,
}) {
  const [aspectRatio, setAspectRatio] = useState(null)

  return (
    <PresentationWorkspace
      viewport={viewport}
      overlay={workspaceOverlay}
      contentWidth={presentationContentWidth(aspectRatio, resource?.type)}
      ariaLabel={(resource?.name || 'Live class material') + ' presentation workspace'}
    >
      <TeachingContextSurface
        resource={resource}
        page={page}
        strokes={legacyStrokes}
        onDocumentInfo={(info) => {
          if (Number(info?.aspectRatio) > 0) setAspectRatio(Number(info.aspectRatio))
        }}
      />
    </PresentationWorkspace>
  )
}

function PdfStage(props) {
  return <ResourceFollowStage {...props} />
}

function SlidesStage(props) {
  return <ResourceFollowStage {...props} />
}

function ImageStage(props) {
  return <ResourceFollowStage {...props} page={1} />
}

function ReadOnlyAnnotations({ strokes = [] }) {
  if (!strokes.length) return null

  return (
    <svg
      viewBox="0 0 1000 1000"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      aria-hidden="true"
    >
      {strokes.map((stroke) => {
        const style = annotationStrokeStyle(stroke)
        return (
          <path
            key={stroke.id}
            d={inkStrokePath(stroke.points)}
            fill="none"
            stroke={style.color}
            strokeWidth={style.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={style.opacity}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
    </svg>
  )
}

function WhiteboardFollowStage({ name = 'Whiteboard', overlay }) {
  return (
    <div
      className="relative mx-auto aspect-[16/9] w-full min-w-0 max-w-[900px] overflow-hidden rounded-[8px] bg-white shadow-[0_18px_55px_rgba(16,24,40,0.18)]"
      style={{
        backgroundImage:
          'linear-gradient(#eef2f7 1px, transparent 1px), linear-gradient(90deg, #eef2f7 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
    >
      <span className="absolute left-4 top-3 z-10 rounded-full bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-muted shadow-sm">
        {name}
      </span>
      {overlay}
    </div>
  )
}

function ScreenFollowStage() {
  return (
    <div className="mx-auto flex h-full min-h-[220px] w-full max-w-[900px] items-center justify-center rounded-[8px] bg-[#101828] shadow-[0_18px_55px_rgba(16,24,40,0.22)]">
      <div className="text-center">
        <Laptop size={44} strokeWidth={1.5} className="mx-auto text-[#84ADFF]" aria-hidden="true" />
        <p className="mt-4 text-[16px] font-semibold text-white">Teacher is sharing their screen</p>
        <p className="mt-1 text-[12px] text-[#98A2B3]">The shared application stays synchronized here.</p>
      </div>
    </div>
  )
}

function LinkFollowStage(props) {
  return <ResourceFollowStage {...props} page={1} />
}

function TeacherPresence({ teacher, initials = 'SA' }) {
  return (
    <span className="hidden shrink-0 items-center gap-2 rounded-full bg-[#F2F4F7] px-2.5 py-1.5 sm:inline-flex">
      <span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-[12px] font-semibold text-white">
        {initials}
      </span>
      <span className="max-w-[150px] truncate text-[12px] font-semibold text-[#42516A]">{teacher}</span>
    </span>
  )
}

function QuestionSheet({ open, questions, questionText, setQuestionText, onAsk, onClose }) {
  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="live-overlay-enter fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-xs lg:items-center lg:justify-center lg:px-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="live-sheet-enter w-full rounded-t-[16px] border border-line bg-white p-4 shadow-[0_-12px_40px_rgba(16,24,40,0.18)] lg:max-w-[540px] lg:rounded-[16px]">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-ink">Ask your teacher</p>
            <p className="mt-0.5 text-[12px] text-muted">Questions appear without interrupting the presentation.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close questions"
            className="ui-icon-button focus-ring rounded-control text-muted hover:bg-subtle"
          >
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>

        <div className="mt-4 max-h-[230px] space-y-2 overflow-y-auto">
          {questions.length ? questions.map((question) => (
            <div key={question.id} className="rounded-row border border-line bg-[#FCFDFE] p-3">
              <p className="text-[12px] leading-[17px] text-[#42516A]">{question.text}</p>
              <p className="mt-1 flex items-center gap-2 text-[12px] text-muted">
                <span>You · {question.time}</span>
                {question.answered ? (
                  <span className="rounded-full bg-success-soft px-2 py-0.5 font-semibold text-success-strong">Answered</span>
                ) : (
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 font-semibold text-brand">Sent</span>
                )}
              </p>
            </div>
          )) : (
            <div className="rounded-row border border-dashed border-line px-3 py-6 text-center">
              <p className="text-[12px] font-medium text-ink">No questions yet</p>
              <p className="mt-1 text-[12px] text-muted">Ask when you need clarification.</p>
            </div>
          )}
        </div>

        <div className="mt-3 flex gap-2">
          <input
            value={questionText}
            onChange={(event) => setQuestionText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onAsk()
            }}
            placeholder="Type a question…"
            className="ui-control ui-control-md focus-ring min-w-0 flex-1 placeholder:text-muted"
          />
          <button
            type="button"
            onClick={onAsk}
            disabled={!questionText.trim()}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={14.5} strokeWidth={1.9} />
            Ask
          </button>
        </div>
      </div>
    </div>
  )
}

function StudentLiveStagePage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const item = getStudentClass(classId)
  const session = getAuthSession()

  const [handRaised, setHandRaised] = useState(false)
  const [questionsOpen, setQuestionsOpen] = useState(false)
  const [questions, setQuestions] = useState([])
  const [questionText, setQuestionText] = useState('')
  const [micOn, setMicOn] = useState(location.state?.teachingMode === 'classroom' ? false : (location.state?.microphone ?? false))
  const [camOn, setCamOn] = useState(location.state?.teachingMode === 'classroom' ? false : (location.state?.camera ?? false))
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [activeSpeakers, setActiveSpeakers] = useState([])
  const [localRoom, setRoomState] = useState(() => getLiveRoomState(classId))
  const [serverStatus, setServerStatus] = useState({ classId: '', phase: 'checking', sessionId: '', error: '' })
  const [retryCount, setRetryCount] = useState(0)
  const stageReadyTiming = useRef({ classId, at: performance.now(), recorded: false })

  useEffect(() => {
    stageReadyTiming.current = { classId, at: performance.now(), recorded: false }
  }, [classId])

  useEffect(() => {
    setRoomState(getLiveRoomState(classId))
    return subscribeToLiveRoomState(classId, (next) => {
      setRoomState((prev) => (isLiveRoomStateEqual(prev, next) ? prev : next))
    })
  }, [classId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined

    let active = true
    let checking = false
    setServerStatus({ classId, phase: 'checking', sessionId: '', error: '' })
    async function checkTeacherStage() {
      if (document.hidden || checking) return
      checking = true
      try {
        const result = await fetchActiveTeachingSession(classId)
        if (!active) return
        if (result.forbidden) {
          setServerStatus({ classId, phase: 'denied', sessionId: '', error: result.error || 'Teaching access denied.' })
        } else if (result.ok && followableLessonId(item, result.session)) {
          setServerStatus({ classId, phase: 'live', sessionId: result.session.id, accountId: session?.userId, session: result.session, error: '' })
        } else if (result.ok || result.notFound) {
          setServerStatus({ classId, phase: 'ended', sessionId: '', error: '' })
        } else {
          setServerStatus({ classId, phase: 'unavailable', sessionId: '', error: result.error || 'Connection to teaching was lost.' })
        }
      } finally { checking = false }
    }
    void checkTeacherStage()
    const timer = window.setInterval(checkTeacherStage, 5000)
    document.addEventListener('visibilitychange', checkTeacherStage)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', checkTeacherStage)
    }
  }, [classId, item?.serverBacked, session?.userId, retryCount])

  const roomState = useMemo(() => item?.serverBacked
    ? liveRoomStateFromServerSession(serverStatus.session) : localRoom,
  [item?.serverBacked, serverStatus.session, localRoom])
  const liveSessionId = followableLessonId(item, serverStatus.session, localRoom)
  const sessionVerified = Boolean(liveSessionId) &&
    (!location.state?.liveSessionId || location.state.liveSessionId === liveSessionId) &&
    (!item?.serverBacked || (serverStatus.classId === classId && serverStatus.phase === 'live' &&
      serverStatus.accountId === session?.userId && serverStatus.sessionId === liveSessionId))

  useEffect(() => {
    if (!sessionVerified || roomState?.status !== 'live' || !liveSessionId) return undefined
    const frame = window.requestAnimationFrame(() => {
      const sample = stageReadyTiming.current
      if (sample.classId !== classId || sample.recorded) return
      sample.recorded = true
      recordClassroomTiming('student-stage-ready', performance.now() - sample.at, true)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [classId, liveSessionId, sessionVerified, roomState?.status])
  const teachingMode = roomState?.teachingMode || location.state?.teachingMode || 'online'
  const classroom = isClassroomTeaching(teachingMode)
  const teachingModeMeta = getTeachingMode(teachingMode)

  // Live Audio Mesh: voice transmission across students and teacher
  useEffect(() => {
    // In-person Follow Class is read-only: never auto-start an audio mesh.
    if (!sessionVerified || !classId || !session?.userId || classroom) return undefined

    const mesh = getOrCreateLiveAudioMesh(classId)
    mesh.joinRoom({
      classId,
      peerId: session.userId,
      name: session.name || 'Student',
      role: 'student',
    })

    if (micOn) {
      mesh.startAudio().catch(() => setMicOn(false))
    }

    const unregSpeaking = mesh.on('speakingChange', (peerId, speaking) => {
      if (peerId === session.userId) {
        setIsSpeaking(speaking)
      }
    })

    const unregPeers = mesh.on('peersChange', (peers) => {
      const speakingList = peers.filter((p) => p.isSpeaking).map((p) => p.name)
      setActiveSpeakers(speakingList)
    })

    return () => {
      unregSpeaking()
      unregPeers()
      destroyLiveAudioMesh(classId)
    }
  }, [classId, session?.userId, classroom, sessionVerified, liveSessionId])

  async function toggleStudentMicrophone() {
    const mesh = getOrCreateLiveAudioMesh(classId)
    if (micOn) {
      mesh.setMuted(true)
      setMicOn(false)
      if (session?.userId) {
        updateLiveParticipantSignal(classId, session.userId, { audioActive: false }, liveSessionId)
      }
    } else {
      try {
        await mesh.startAudio()
        mesh.setMuted(false)
        setMicOn(true)
        if (session?.userId) {
          updateLiveParticipantSignal(classId, session.userId, { audioActive: true }, liveSessionId)
        }
      } catch (err) {
        console.warn('Microphone error:', err)
        setMicOn(false)
      }
    }
  }

  useEffect(() => {
    if (!session?.userId) return () => undefined

    const initials = String(session.name || 'Student')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase()

    function publishPresence() {
      if (document.hidden || !sessionVerified || roomState?.status !== 'live') return
      updateLiveParticipantSignal(classId, session.userId, {
        name: session.name || 'Student',
        initials,
        handRaised,
        audioActive: micOn,
      }, liveSessionId)
    }

    publishPresence()
    const timer = window.setInterval(publishPresence, 3000)
    document.addEventListener('visibilitychange', publishPresence)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', publishPresence)
    }
  }, [classId, liveSessionId, session?.userId, session?.name, handRaised, micOn, sessionVerified, roomState?.status])

  useEffect(() => {
    return () => {
      if (session?.userId) {
        removeLiveParticipantSignal(classId, session.userId, liveSessionId)
      }
    }
  }, [classId, liveSessionId, session?.userId])

  useEffect(() => {
    if (!session?.userId) return

    const signal = roomState?.participantSignals?.[session.userId]
    if (signal && signal.handRaised === false && handRaised) {
      setHandRaised(false)
    }

    if (Array.isArray(roomState?.questions)) {
      const mine = roomState.questions
        .filter((question) => question.userId === session.userId)
        .map((question) => ({
          id: question.id,
          text: question.text,
          time: question.time || 'just now',
          answered: Boolean(question.answered),
        }))

      if (mine.length > 0) {
        setQuestions((current) =>
          JSON.stringify(current) === JSON.stringify(mine) ? current : mine,
        )
      }
    }
  }, [roomState?.participantSignals, roomState?.questions, session?.userId])

  const classResources = item?.resources || []
  const fallbackResource = useMemo(
    () =>
      classResources[0] || {
        id: 'live-resource',
        name: roomState?.resource?.name || 'Live class material',
        type: roomState?.resource?.kind || 'pdf',
        total: roomState?.resource?.total || 1,
      },
    [classResources, roomState?.resource],
  )

  const activeResource = useMemo(() => {
    if (!roomState?.resource) return fallbackResource
    const matched = classResources.find((resource) => resource.id === roomState.resource.id)
    return {
      ...(matched || {}),
      id: roomState.resource.id,
      name: roomState.resource.name || matched?.name || 'Teacher resource',
      type: roomState.resource.kind || matched?.type || 'pdf',
      total: roomState.resource.total || matched?.total || 1,
    }
  }, [fallbackResource, classResources, roomState?.resource])

  const mode = roomState?.status === 'live' ? roomState.mode || 'resource' : 'resource'
  const page = roomState?.status === 'live' ? roomState.page || 1 : 1
  const annotations = roomState?.status === 'live' ? roomState.annotations || [] : []
  const workspaceAnnotations = annotations.filter((stroke) => stroke?.space === 'workspace-v1')
  const legacyAnnotations = annotations.filter((stroke) => stroke?.space !== 'workspace-v1')
  const presentationViewport = roomState?.viewport || { zoom: 1, panX: 0, panY: 0 }

  function askQuestion() {
    const text = questionText.trim()
    if (!text) return

    const question = {
      id: 'q-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      text,
      time: 'just now',
      userId: session?.userId || 'student',
      name: session?.name || 'Student',
    }

    setQuestions((current) => [...current, question])
    addLiveQuestion(classId, question, liveSessionId)
    setQuestionText('')
  }

  function toggleHand() {
    setHandRaised((value) => !value)
  }

  function leaveClass() {
    if (session?.userId && liveSessionId) {
      removeLiveParticipantSignal(classId, session.userId, liveSessionId)
    }
    navigate(item?.id ? '/student/classes/' + item.id : '/student/classes')
  }

  if (item && !sessionVerified && (!item.serverBacked ||
      (serverStatus.classId === classId && ['live', 'ended', 'denied'].includes(serverStatus.phase)))) {
    return <Navigate replace to={'/student/classes/' + encodeURIComponent(classId)} />
  }
  if (!item || !sessionVerified) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F4F7FB] px-4">
        <section className="w-full max-w-[460px] rounded-panel border border-line bg-white p-5 text-center shadow-panel">
          <p role={serverStatus.phase === 'unavailable' || serverStatus.phase === 'denied' ? 'alert' : 'status'}
            className="ui-label text-muted">
            {serverStatus.phase === 'unavailable' ? 'Connection lost' :
              serverStatus.phase === 'denied' ? 'Class access unavailable' :
                roomState?.status === 'ended' || serverStatus.phase === 'ended' ? 'Class finished' : 'Teaching session'}
          </p>
          <h1 className="mt-1 ui-section-title text-ink">
            {serverStatus.phase === 'checking' && item?.serverBacked ? 'Checking teacher connection…'
              : serverStatus.phase === 'denied' ? 'You cannot follow this class.'
                : serverStatus.phase === 'unavailable' ? 'The live stage could not be verified.'
                  : roomState?.status === 'ended' || serverStatus.phase === 'ended' ? 'This live class has ended.'
                    : 'The teacher is not live yet.'}
          </h1>
          <p className="mt-2 ui-body-sm text-muted">
            {serverStatus.error || 'Return to the class page or retry when the teacher is ready.'}
          </p>
          {item?.serverBacked && ['unavailable', 'ended', 'denied'].includes(serverStatus.phase) ? (
            <button type="button" onClick={() => setRetryCount((count) => count + 1)}
              className="ui-control ui-control-md ui-button focus-ring mt-3 border-line bg-white text-brand">
              Retry live connection
            </button>
          ) : null}
          <button
            type="button"
            onClick={leaveClass}
            className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
          >
            Back to class
          </button>
        </section>
      </div>
    )
  }

  const classTitle = item?.title || item?.name || 'Live Class'
  const classTeacher = item?.teacher || 'Teacher'

  const stageTitle =
    mode === 'whiteboard'
      ? roomState?.board?.name || 'Whiteboard'
      : mode === 'screen'
        ? 'Screen share'
        : activeResource.name

  const stageMeta =
    mode === 'whiteboard'
      ? 'Live whiteboard'
      : mode === 'screen'
        ? 'Teacher screen'
        : activeResource.type === 'pdf'
          ? 'Page ' + page
          : activeResource.type === 'slides'
            ? 'Presentation'
            : activeResource.type === 'link'
              ? 'External reference'
              : 'Image'

  const stageAnnotationLayer =
    mode !== 'screen' ? (
      <ReadOnlyAnnotations
        strokes={mode === 'resource' ? workspaceAnnotations : annotations}
      />
    ) : null

  return (
    <div className="live-room-enter flex h-screen flex-col overflow-hidden bg-[#0B1220]">
      <header className="flex h-[60px] shrink-0 items-center border-b border-white/10 px-3 text-white sm:px-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={
                'rounded-full px-2 py-0.5 text-[12px] font-semibold tracking-[0.04em] ' +
                (classroom ? 'bg-brand/25 text-[#A9C7FF]' : 'bg-danger text-white')
              }
            >
              {classroom ? 'IN CLASS' : teachingModeMeta.shortLabel.toUpperCase()}
            </span>
            <h1 className="truncate text-[13px] font-semibold">{classTitle}</h1>
          </div>
          <p className="mt-0.5 truncate text-[12px] text-[#98A2B3]">{classTeacher}</p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={leaveClass}
            className="focus-ring inline-flex items-center gap-1.5 rounded-[8px] border border-white/10 bg-white/5 px-3 py-1.5 text-[12px] font-semibold text-[#D0D5DD] transition-colors hover:bg-white/10 hover:text-white"
          >
            Leave
          </button>
        </div>
      </header>

      <main className={'relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#E8EDF4] ' + (classroom ? 'pb-0' : 'pb-[78px]')}>
        <div className="flex min-h-[54px] shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-ink">{stageTitle}</p>
            <p className="mt-0.5 text-[12px] text-muted">{stageMeta}</p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {activeSpeakers.length ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-[11.5px] font-semibold text-success-strong animate-pulse">
                <span className="h-2 w-2 rounded-full bg-success" />
                Speaking: {activeSpeakers[0]}
              </span>
            ) : null}
            <TeacherPresence teacher={classTeacher} />
            <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1.5 text-[12px] font-semibold text-success-strong">
              <span className="live-follow-dot h-1.5 w-1.5 rounded-full bg-success" />
              Following
            </span>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-1.5 sm:p-3">
          <div className="h-full min-h-0 overflow-auto rounded-[10px] bg-[#DDE4EE]">
            <div
              key={mode + ':' + (activeResource?.id || 'none') + ':' + page}
              className="live-stage-swap relative flex min-h-full min-w-0 items-start justify-center p-1 sm:p-3"
            >
              {mode === 'whiteboard' ? (
                <WhiteboardFollowStage
                  name={roomState?.board?.name || 'Whiteboard'}
                  overlay={stageAnnotationLayer}
                />
              ) : mode === 'screen' ? (
                <ScreenFollowStage />
              ) : activeResource.type === 'slides' ? (
                <SlidesStage
                  resource={activeResource}
                  page={page}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyAnnotations}
                  viewport={presentationViewport}
                />
              ) : activeResource.type === 'image' ? (
                <ImageStage
                  resource={activeResource}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyAnnotations}
                  viewport={presentationViewport}
                />
              ) : activeResource.type === 'link' ? (
                <LinkFollowStage
                  resource={activeResource}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyAnnotations}
                  viewport={presentationViewport}
                />
              ) : (
                <PdfStage
                  resource={activeResource}
                  page={page}
                  workspaceOverlay={stageAnnotationLayer}
                  legacyStrokes={legacyAnnotations}
                  viewport={presentationViewport}
                />
              )}
            </div>
          </div>
        </div>
      </main>

      {!classroom ? (
        <div className="live-dock-enter pointer-events-none fixed inset-x-0 bottom-3.5 z-30 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-[14px] border border-white/10 bg-[#0B1220]/95 p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.36)] backdrop-blur">
            <button
              type="button"
              onClick={toggleHand}
              aria-pressed={handRaised}
              className={
                'focus-ring flex h-11 min-w-[76px] flex-col items-center justify-center rounded-[9px] px-2 text-[11px] font-medium leading-tight transition-all ' +
                (handRaised
                  ? 'bg-attention/20 text-[#FEC84B] font-semibold'
                  : 'text-[#98A2B3] hover:bg-white/[0.06] hover:text-white')
              }
            >
              <Hand size={16} strokeWidth={1.9} aria-hidden="true" />
              <span className="mt-1">{handRaised ? 'Hand raised' : 'Raise hand'}</span>
            </button>

            <button
              type="button"
              onClick={() => setQuestionsOpen(true)}
              className="focus-ring flex h-11 min-w-[66px] flex-col items-center justify-center rounded-[9px] px-2 text-[11px] font-medium leading-tight text-[#98A2B3] transition-all hover:bg-white/[0.06] hover:text-white"
            >
              <MessageCircleQuestion size={16} strokeWidth={1.9} aria-hidden="true" />
              <span className="mt-1">Ask</span>
            </button>

            <span className="mx-0.5 h-7 w-px bg-white/10" />

            <button
              type="button"
              onClick={toggleStudentMicrophone}
              aria-pressed={micOn}
              className={
                'focus-ring relative grid h-11 w-11 place-items-center rounded-[9px] transition-colors ' +
                (micOn
                  ? 'bg-brand text-white shadow-xs'
                  : 'text-[#98A2B3] hover:bg-white/[0.06] hover:text-white')
              }
              aria-label={micOn ? 'Mute microphone (Voice live)' : 'Unmute microphone'}
              title={micOn ? (isSpeaking ? 'Speaking now - Mic live' : 'Microphone on - Transmitting voice') : 'Microphone muted'}
            >
              <Mic size={17} strokeWidth={1.9} />
              {micOn && isSpeaking ? (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-success ring-2 ring-[#0B1220] animate-pulse" />
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setCamOn((value) => !value)}
              aria-pressed={camOn}
              className={
                'focus-ring grid h-11 w-11 place-items-center rounded-[9px] transition-colors ' +
                (camOn ? 'bg-white/15 text-white' : 'text-[#98A2B3] hover:bg-white/[0.06] hover:text-white')
              }
              aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
            >
              <Video size={17} strokeWidth={1.9} />
            </button>
          </div>
        </div>
      ) : null}


      <QuestionSheet
        open={!classroom && questionsOpen}
        questions={questions}
        questionText={questionText}
        setQuestionText={setQuestionText}
        onAsk={askQuestion}
        onClose={() => setQuestionsOpen(false)}
      />
    </div>
  )
}

export default StudentLiveStagePage
