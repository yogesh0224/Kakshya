import '../styles/FollowLesson.css'
import FeedbackToast from '../components/FeedbackToast'
import { whiteboardBackgroundStyle } from '../lib/whiteboardBackground'
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  Hand,
  ArrowLeft, Maximize, Minimize, Minus, Plus,
  MessageCircleQuestion,
  Mic,
  Send,
  MicOff,
  X,
} from 'lucide-react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getStudentClass } from '../data/studentExperience'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import { editableAnnotationStrokes, retainedAnnotationStrokes } from '../lib/annotationEditing'
import { PresentationWorkspace, PresentationInkFrameContext, presentationFitPageWidth } from '../components/PresentationWorkspace'
import { getAuthSession } from '../lib/localAuth'
import {
  addLiveQuestion,
  getLiveRoomState,
  isLiveRoomStateEqual,
  removeLiveParticipantSignal,
  subscribeToLiveRoomState,
  updateLiveParticipantSignal,
} from '../lib/localLiveRoom'
import { isClassroomTeaching } from '../lib/teachingSessionMode'
import { annotationStrokeStyle } from '../lib/annotationStyles'
import { inkStrokePath } from '../lib/inkStroke'
import { followableLessonId } from '../lib/studentClassStatus'
import { fetchActiveTeachingSession, liveRoomStateFromServerSession } from '../lib/teachingApi'
import { recordClassroomTiming } from '../lib/classroomPerformance'
import { getOrCreateLiveAudioMesh, destroyLiveAudioMesh } from '../lib/liveAudioMesh'

function ResourceFollowStage({
  resource,
  page,
  writingAspect,
  workspaceOverlay,
  legacyStrokes,
  viewport,
}) {
  const [aspectRatio, setAspectRatio] = useState(null)

  return (
    <PresentationWorkspace
      viewport={viewport}
      overlay={workspaceOverlay}
      boardPresentation
      savedWritingAspect={writingAspect}
      pageWidth={presentationFitPageWidth(aspectRatio, resource?.type)}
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

function ReadOnlyAnnotations({ strokes = [] }) {
  const frame = useContext(PresentationInkFrameContext)
  if (!strokes.length) return null

  return (
    <svg
      viewBox={frame?.viewBox || '0 0 1000 1000'}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      aria-hidden="true"
    >
      {strokes.map((stroke) => {
        const style = annotationStrokeStyle(stroke)
        return (
          <path
            key={stroke.id}
            d={inkStrokePath(stroke.points, stroke.space)}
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

function QuestionSheet({ open, questions, questionText, setQuestionText, onAsk, onClose }) {
  const dialog = useRef(null)
  const input = useRef(null)
  useEffect(() => {
    if (!open) return
    const node = dialog.current
    node.showModal()
    input.current.focus()
    return () => node.close()
  }, [open])

  if (!open) return null
  return (
    <dialog ref={dialog} className="follow-questions" aria-labelledby="follow-question-title"
      onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div>
        <header>
          <h2 id="follow-question-title">Ask your teacher</h2>
          <button type="button" onClick={onClose} aria-label="Close questions"><X size={18} /></button>
        </header>
        {questions.length > 0 && <ol aria-live="polite">
          {questions.map(question => (
            <li key={question.id}>{question.text}<small>{question.answered ? 'Answered' : 'Sent'}</small></li>
          ))}
        </ol>}
        <form onSubmit={event => { event.preventDefault(); onAsk(); input.current.focus() }}>
          <input ref={input} value={questionText} aria-label="Question"
            onChange={event => setQuestionText(event.target.value)} placeholder="Your question" />
          <button type="submit" disabled={!questionText.trim()}><Send size={16} /> Send</button>
        </form>
      </div>
    </dialog>
  )
}

function LessonViewer({ title, teacher, material, pageLabel, writingAspect, onLeave, children, footer }) {
  const root = useRef(null)
  const scroll = useRef(null)
  const frame = useRef(null)
  const center = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === root.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === root.current) await document.exitFullscreen()
      else await root.current.requestFullscreen()
    } catch {
      setMessage('Full screen is unavailable.')
    }
  }

  // Keep the same point on the board in view as the student changes scale.
  function resize(next) {
    const view = scroll.current.getBoundingClientRect()
    const sheet = frame.current.getBoundingClientRect()
    center.current = [(view.left + view.width / 2 - sheet.left) / sheet.width,
      (view.top + view.height / 2 - sheet.top) / sheet.height]
    setZoom(next)
  }
  useLayoutEffect(() => {
    if (!center.current) return
    const view = scroll.current
    const sheet = frame.current
    view.scrollLeft = center.current[0] * sheet.offsetWidth - view.clientWidth / 2
    view.scrollTop = center.current[1] * sheet.offsetHeight - view.clientHeight / 2
    center.current = null
  }, [zoom])

  return (
    <div className="follow-view" ref={root}>
      <header className="follow-header">
        <button type="button" onClick={onLeave} aria-label="Back to class" title="Back to class">
          <ArrowLeft size={20} />
        </button>
        <div className="follow-identity">
          <h1 title={title}>{title}</h1>
          <p>{teacher}</p>
        </div>
        <div className="follow-material" aria-live="polite" aria-atomic="true">
          <strong title={material}>{material}</strong>
          {pageLabel && <span key={pageLabel}>{pageLabel}</span>}
        </div>
        <span className="follow-status" role="status">Following</span>
        <div className="follow-tools" role="group" aria-label="Lesson view">
          <button type="button" disabled={zoom <= 1} onClick={() => resize(zoom - .25)} aria-label="Zoom out">
            <Minus size={17} />
          </button>
          <button type="button" disabled={zoom === 1} onClick={() => resize(1)}
            aria-label={'Fit lesson, currently ' + zoom * 100 + '%'} title="Fit lesson">{zoom * 100}%</button>
          <button type="button" disabled={zoom >= 3} onClick={() => resize(zoom + .25)} aria-label="Zoom in">
            <Plus size={17} />
          </button>
          {document.fullscreenEnabled && <button type="button" onClick={toggleFullscreen}
            aria-label={fullscreen ? 'Exit full screen' : 'Full screen'} title={fullscreen ? 'Exit full screen' : 'Full screen'}>
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>}
        </div>
      </header>
      <main className="follow-canvas" aria-label="Lesson">
        <div className="follow-scroll" tabIndex={zoom > 1 ? 0 : -1} ref={scroll}>
          <div className="follow-frame" ref={frame} style={{ '--follow-scale': zoom, '--follow-aspect': writingAspect }}>{children}</div>
        </div>
      </main>
      {footer}
      <FeedbackToast message={message} onDismiss={() => setMessage('')} />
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
  const [micError, setMicError] = useState('')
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
    setMicError('')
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
      } catch {
        setMicError('Microphone unavailable. Check browser permissions.')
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
  const workspaceAnnotations = editableAnnotationStrokes(annotations, 'resource')
  const legacyAnnotations = retainedAnnotationStrokes(annotations, 'resource')
  const writingAspect = mode !== 'resource' ? 16 / 9 : workspaceAnnotations.reduce((ratio, stroke) => {
    const width = Number(stroke.workspaceAspectRatio)
    return stroke.space === 'workspace-v2' && width > ratio && width <= 8 ? width : ratio
  }, 16 / 9)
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
    navigate(item?.id ? '/student/classes/' + item.id : '/student/classes', { replace: true })
  }

  if (item && !sessionVerified && (!item.serverBacked ||
      (serverStatus.classId === classId && ['live', 'ended', 'denied'].includes(serverStatus.phase)))) {
    return <Navigate replace to={'/student/classes/' + encodeURIComponent(classId)} />
  }
  if (!item || !sessionVerified) {
    const unavailable = serverStatus.phase === 'unavailable'
    return (
      <main className="follow-connection">
        <h1 role={unavailable ? 'alert' : 'status'}>
          {!item ? 'Class unavailable' : unavailable ? 'Connection lost' : 'Connecting to lesson…'}
        </h1>
        <div>
          <button type="button" onClick={leaveClass}><ArrowLeft size={16} /> Back to class</button>
          {item && unavailable && <button type="button" onClick={() => setRetryCount(count => count + 1)}>
            Retry live connection
          </button>}
        </div>
      </main>
    )
  }

  const stageTitle =
    mode === 'whiteboard'
      ? roomState?.board?.name || 'Whiteboard'
      : mode === 'screen'
        ? 'Screen share'
        : activeResource.name

  const slides = ['slides', 'pptx'].includes(activeResource.type)
  const paged = mode === 'resource' && (slides || activeResource.type === 'pdf')
  const pageLabel = paged ? (slides ? 'Slide ' : 'Page ') + page : ''
  const overlay = <ReadOnlyAnnotations strokes={mode === 'resource' ? workspaceAnnotations : annotations} />

  return (
    <LessonViewer title={item.title || item.name || 'Class'} teacher={item.teacher}
      material={stageTitle} writingAspect={writingAspect} pageLabel={pageLabel} onLeave={leaveClass}
      footer={!classroom && (
        <footer className="follow-participation">
          {activeSpeakers.length > 0 && <span role="status">{activeSpeakers[0]} is speaking</span>}
          <button type="button" onClick={toggleHand} aria-pressed={handRaised}>
            <Hand size={17} /> {handRaised ? 'Lower hand' : 'Raise hand'}
          </button>
          <button type="button" onClick={() => setQuestionsOpen(true)} aria-haspopup="dialog">
            <MessageCircleQuestion size={17} /> Ask
          </button>
          <button type="button" onClick={toggleStudentMicrophone} aria-pressed={micOn}
            aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}>
            {micOn ? <Mic size={18} /> : <MicOff size={18} />}
            {micOn && isSpeaking ? 'Speaking' : micOn ? 'Mute' : 'Unmute'}
          </button>
          <QuestionSheet open={questionsOpen} questions={questions} questionText={questionText}
            setQuestionText={setQuestionText} onAsk={askQuestion} onClose={() => setQuestionsOpen(false)} />
          <FeedbackToast message={micError} tone="error" onDismiss={() => setMicError('')} />
        </footer>
      )}>
      {mode === 'whiteboard' ? (
        <div role="img" aria-label={stageTitle} className="follow-board"
          style={whiteboardBackgroundStyle(roomState.board?.backgroundStyle || 'grid')}>
          {overlay}
        </div>
      ) : mode === 'screen' ? (
        <p className="follow-screen">Screen preview unavailable</p>
      ) : (
        <ResourceFollowStage key={activeResource.id + ':' + page} resource={activeResource}
          page={paged ? page : 1} writingAspect={writingAspect} workspaceOverlay={overlay} legacyStrokes={legacyAnnotations}
          viewport={presentationViewport} />
      )}
    </LessonViewer>
  )
}

export default StudentLiveStagePage
