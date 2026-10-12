import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Hand,
  Laptop,
  Maximize2,
  MessageCircleQuestion,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Video,
  Volume2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getStudentClass } from '../data/studentExperience'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
import RealtimeClassroomPanel from '../components/RealtimeClassroomPanel'
import LiveScreenShare from '../components/LiveScreenShare'
import { PresentationWorkspace, presentationContentWidth } from '../components/PresentationWorkspace'
import { getAuthSession } from '../lib/localAuth'
import {
  addLiveQuestion,
  getLiveRoomState,
  removeLiveParticipantSignal,
  subscribeToLiveRoomState,
  updateLiveParticipantSignal,
} from '../lib/localLiveRoom'
import { getTeachingMode, isClassroomTeaching } from '../lib/teachingSessionMode'
import { annotationStrokeStyle } from '../lib/annotationStyles'
import { hydrateActiveLiveRoom } from '../lib/teachingApi'
import {
  fitStudentStage,
  studentStageScale,
  STUDENT_STAGE_REFERENCE_WIDTH,
  STUDENT_STAGE_REFERENCE_HEIGHT,
} from '../lib/studentStageFit'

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
          <polyline
            key={stroke.id}
            points={(stroke.points || []).map((point) => point.x + ',' + point.y).join(' ')}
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
      className="relative mx-auto aspect-[16/9] w-full max-w-[900px] overflow-hidden rounded-[8px] bg-white shadow-[0_18px_55px_rgba(16,24,40,0.18)]"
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
    <div className="mx-auto flex h-full min-h-0 w-full items-center justify-center rounded-[8px] bg-[#101828] shadow-[0_18px_55px_rgba(16,24,40,0.22)]">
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
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-50 flex items-end bg-black/40 lg:items-center lg:justify-center lg:px-4">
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
  const [micOn, setMicOn] = useState(location.state?.teachingMode === 'classroom' ? false : (location.state?.microphone ?? true))
  const [camOn, setCamOn] = useState(location.state?.teachingMode === 'classroom' ? false : (location.state?.camera ?? false))
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))
  const [remoteScreen, setRemoteScreen] = useState(null)
  const [showDiscussion, setShowDiscussion] = useState(false)
  const stageContainerRef = useRef(null)
  const studentMediaActions = useRef(null)
  const [stageBounds, setStageBounds] = useState({ width: 0, height: 0 })
  const [studentMedia, setStudentMedia] = useState({
    connection: 'connecting',
    micOn: false,
    canSpeak: false,
    handRaised: false,
    soundBlocked: false,
    busy: false,
    error: '',
  })

  useEffect(() => {
    const container = stageContainerRef.current
    if (!container) return undefined
    const update = () => {
      const width = container.clientWidth
      const height = container.clientHeight
      setStageBounds((previous) => (
        previous.width === width && previous.height === height
          ? previous
          : { width, height }
      ))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(container)
    return () => observer.disconnect()
  }, [roomState?.status])

  const fittedStage = fitStudentStage(stageBounds.width, stageBounds.height)
  const presentationScale = studentStageScale(fittedStage.width)

  useEffect(() => {
    setRoomState(getLiveRoomState(classId))
    return subscribeToLiveRoomState(classId, setRoomState)
  }, [classId])

  useEffect(() => {
    if (!item?.serverBacked) return undefined

    hydrateActiveLiveRoom(classId)
    const timer = window.setInterval(() => hydrateActiveLiveRoom(classId), 1000)
    return () => window.clearInterval(timer)
  }, [classId, item?.serverBacked])

  const liveSessionId =
    roomState?.status === 'live' ? roomState.liveSessionId || '' : ''
  const teachingMode = roomState?.teachingMode || location.state?.teachingMode || 'online'
  const classroom = isClassroomTeaching(teachingMode)
  const teachingModeMeta = getTeachingMode(teachingMode)

  useEffect(() => {
    if (!session?.userId || !liveSessionId) return () => undefined

    const initials = String(session.name || 'Student')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase()

    function publishPresence() {
      updateLiveParticipantSignal(classId, session.userId, {
        name: session.name || 'Student',
        initials,
        handRaised,
      }, liveSessionId)
    }

    publishPresence()
    const timer = window.setInterval(publishPresence, 15000)

    return () => {
      window.clearInterval(timer)
      removeLiveParticipantSignal(classId, session.userId, liveSessionId)
    }
  }, [classId, liveSessionId, session?.userId, session?.name, handRaised])

  useEffect(() => {
    if (!session?.userId) return

    const signal = roomState?.participantSignals?.[session.userId]
    if (typeof signal?.handRaised === 'boolean' && signal.handRaised !== handRaised) {
      setHandRaised(signal.handRaised)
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

      setQuestions((current) =>
        JSON.stringify(current) === JSON.stringify(mine) ? current : mine,
      )
    }
  }, [roomState?.participantSignals, roomState?.questions, session?.userId, handRaised])

  const fallbackResource = useMemo(
    () =>
      item.resources[0] || {
        id: 'live-resource',
        name: roomState?.resource?.name || 'Live class material',
        type: roomState?.resource?.kind || 'pdf',
        total: roomState?.resource?.total || 1,
      },
    [item.resources, roomState?.resource],
  )

  const activeResource = useMemo(() => {
    if (!roomState?.resource) return fallbackResource
    const matched = item.resources.find((resource) => resource.id === roomState.resource.id)
    return {
      ...(matched || {}),
      id: roomState.resource.id,
      name: roomState.resource.name || matched?.name || 'Teacher resource',
      type: roomState.resource.kind || matched?.type || 'pdf',
      total: roomState.resource.total || matched?.total || 1,
    }
  }, [fallbackResource, item.resources, roomState?.resource])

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
      id: 'q-' + Date.now(),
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
    if (!liveSessionId) return
    setHandRaised((value) => !value)
  }

  function leaveClass() {
    if (session?.userId && liveSessionId) {
      removeLiveParticipantSignal(classId, session.userId, liveSessionId)
    }
    navigate('/student/classes/' + item.id)
  }

  if (roomState?.status !== 'live' || !liveSessionId) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F4F7FB] px-4">
        <section className="w-full max-w-[460px] rounded-panel border border-line bg-white p-5 text-center shadow-panel">
          <p className="ui-label text-muted">{roomState?.status === 'ended' ? 'Class finished' : 'Teaching session'}</p>
          <h1 className="mt-1 ui-section-title text-ink">
            {roomState?.status === 'ended' ? 'This live class has ended.' : 'The teacher is not live yet.'}
          </h1>
          <p className="mt-2 ui-body-sm text-muted">
            Return to the class page and follow again when an active teaching session is available.
          </p>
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

  const audioReady = studentMedia.connection === 'connected'
  const audioStatus = studentMedia.soundBlocked
    ? 'Enable audio'
    : audioReady
      ? 'Audio connected'
      : studentMedia.connection === 'reconnecting'
        ? 'Reconnecting…'
        : studentMedia.connection === 'connecting'
          ? 'Connecting…'
          : 'Audio disconnected'

  function audioAction() {
    // Don't discard a useful failure message by immediately reconnecting.
    // Show the media diagnostics first; the panel offers an explicit retry.
    if (studentMedia.error) setShowDiscussion(true)
    else if (studentMedia.soundBlocked) studentMediaActions.current?.enableAudio()
    else if (studentMedia.connection === 'disconnected') studentMediaActions.current?.reconnect()
    else setShowDiscussion(true)
  }

  return (
    <div className="live-room-enter flex h-screen flex-col overflow-hidden bg-[#0B1220]">
      <header className="flex h-[64px] shrink-0 items-center justify-between gap-3 border-b border-white/10 bg-[#0B1220] px-3 text-white sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={'rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ' +
              (classroom ? 'bg-[#23406B] text-[#C2DAFF]' : 'bg-[#D92D20] text-white')}>
              {classroom ? 'In class' : 'Live'}
            </span>
            <h1 className="truncate text-[14px] font-semibold">{item.title}</h1>
          </div>
          <p className="mt-0.5 truncate text-[12px] text-[#AAB8CF]">
            {item.teacher} · {teachingModeMeta.label || teachingModeMeta.shortLabel}
          </p>
        </div>
        <button type="button" onClick={leaveClass}
          className="focus-ring shrink-0 rounded-[8px] border border-white/20 px-3 py-2 text-[12px] font-semibold text-white hover:bg-white/10">
          Leave class
        </button>
      </header>

      <main className={'relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#E8EDF4] ' +
        (!classroom && item.serverBacked ? 'pb-[82px]' : !classroom ? 'pb-[72px]' : '')}>
        <div className="flex min-h-[60px] shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-3 py-2 sm:px-5">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-ink">{stageTitle}</p>
            <p className="mt-0.5 text-[12px] text-muted">
              {stageMeta}{mode === 'resource' && activeResource.total > 1
                ? ' · ' + page + ' / ' + activeResource.total : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <TeacherPresence teacher={item.teacher} />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1.5 text-[11px] font-semibold text-success-strong">
              <span className="live-follow-dot h-1.5 w-1.5 rounded-full bg-success" />
              Following
            </span>
            <button type="button" onClick={() => stageContainerRef.current?.requestFullscreen?.()}
              title="Fullscreen presentation" aria-label="Fullscreen presentation"
              className="focus-ring grid h-8 w-8 place-items-center rounded-[8px] border border-line text-[#475467] hover:bg-subtle">
              <Maximize2 size={16} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-2 sm:p-3">
          <div ref={stageContainerRef} className="relative h-full min-h-0 w-full overflow-hidden rounded-[10px] bg-[#DDE4EE]">
            <div className="absolute inset-0 flex items-center justify-center p-3">
              <div key={mode + ':' + (activeResource?.id || 'none') + ':' + page}
                className="live-stage-swap relative shrink-0 overflow-hidden"
                style={fittedStage.width ? {
                  width: fittedStage.width,
                  height: fittedStage.height,
                } : { width: '100%', aspectRatio: '16 / 9' }}>
                <div className="relative"
                  style={{
                    width: STUDENT_STAGE_REFERENCE_WIDTH,
                    height: STUDENT_STAGE_REFERENCE_HEIGHT,
                    transform: 'scale(' + presentationScale + ')',
                    transformOrigin: 'top left',
                  }}>
                  {remoteScreen && item.serverBacked ? (
                  <div className="absolute inset-0 z-20">
                    <LiveScreenShare track={remoteScreen} />
                  </div>
                ) : null}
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
          </div>
        </div>
      </main>

      {!classroom && item.serverBacked && liveSessionId ? (
        <>
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0B1220]/95 text-white shadow-[0_-12px_30px_rgba(0,0,0,0.16)] backdrop-blur">
            <div className="mx-auto flex h-[76px] max-w-[960px] items-center justify-between gap-1 px-2 sm:gap-3 sm:px-5">
              <button type="button" disabled={studentMedia.busy}
                onClick={() => studentMediaActions.current?.toggleHand()}
                aria-pressed={studentMedia.handRaised}
                className={'focus-ring flex min-w-[76px] flex-col items-center justify-center gap-1 rounded-[9px] px-2 py-2 text-[11px] font-semibold disabled:opacity-50 sm:min-w-[110px] ' +
                  (studentMedia.handRaised ? 'bg-[#1849A9] text-white' : 'text-[#D0D5DD] hover:bg-white/10')}>
                <Hand size={18} />
                {studentMedia.handRaised ? 'Hand raised' : 'Raise hand'}
              </button>
              {studentMedia.canSpeak ? (
                <button type="button" disabled={!audioReady || studentMedia.busy}
                  onClick={() => studentMediaActions.current?.toggleMicrophone()}
                  aria-pressed={studentMedia.micOn}
                  className={'focus-ring flex min-w-[68px] flex-col items-center justify-center gap-1 rounded-[9px] px-2 py-2 text-[11px] font-semibold disabled:opacity-50 ' +
                    (studentMedia.micOn ? 'bg-[#1849A9] text-white' : 'text-[#D0D5DD] hover:bg-white/10')}>
                  {studentMedia.micOn ? <Mic size={18} /> : <MicOff size={18} />}
                  {studentMedia.micOn ? 'Mute' : 'Speak'}
                </button>
              ) : null}
              <button type="button" onClick={() => setShowDiscussion((value) => !value)}
                aria-expanded={showDiscussion} aria-controls="student-live-discussion"
                className={'focus-ring flex min-w-[76px] flex-col items-center justify-center gap-1 rounded-[9px] px-2 py-2 text-[11px] font-semibold sm:min-w-[105px] ' +
                  (showDiscussion ? 'bg-[#1849A9] text-white' : 'text-[#D0D5DD] hover:bg-white/10')}>
                <MessageCircleQuestion size={18} />
                Discussion
              </button>
              <button type="button" onClick={audioAction}
                aria-label={audioStatus + (studentMedia.error ? '. Open audio diagnostics or retry' : '')}
                className={'focus-ring flex min-w-0 items-center gap-2 rounded-[9px] px-2 py-2 text-left text-[11px] font-semibold sm:px-3 ' +
                  (audioReady && !studentMedia.soundBlocked
                    ? 'bg-[#113D35] text-[#9CE9CD] hover:bg-[#145144]'
                    : 'bg-[#50321C] text-[#FFD9A0] hover:bg-[#634026]')}>
                {studentMedia.soundBlocked ? <Volume2 size={17} className="shrink-0" /> :
                  audioReady ? <Wifi size={17} className="shrink-0" /> :
                    studentMedia.connection === 'disconnected' ? <RefreshCw size={17} className="shrink-0" /> :
                      <WifiOff size={17} className="shrink-0" />}
                <span className="max-w-[106px] truncate sm:max-w-none">{audioStatus}</span>
              </button>
            </div>
          </div>
          <div id="student-live-discussion"
            className={showDiscussion
              ? 'fixed bottom-[86px] left-3 right-3 top-[135px] z-40 overflow-y-auto rounded-xl shadow-xl sm:left-auto sm:top-[138px] sm:w-[360px]'
              : 'fixed bottom-[86px] right-3 top-[138px] z-40 hidden sm:w-[360px]'}>
            <RealtimeClassroomPanel
              sessionId={liveSessionId}
              isTeacher={false}
              onRemoteScreenChange={setRemoteScreen}
              controlRef={studentMediaActions}
              onStudentStateChange={setStudentMedia}
              hideStudentActions
            />
          </div>
        </>
      ) : null}

      {!classroom && !item.serverBacked ? (
              <div className="live-dock-enter fixed inset-x-0 bottom-3 z-30 flex justify-center px-3">
                <div className="flex items-center gap-1 rounded-[13px] border border-white/10 bg-[#0B1220]/95 p-1.5 shadow-[0_14px_42px_rgba(0,0,0,0.32)] backdrop-blur">
                  <button
                    type="button"
                    onClick={toggleHand}
                    aria-pressed={handRaised}
                    className={
                      'focus-ring flex h-11 min-w-[72px] flex-col items-center justify-center rounded-[8px] px-2 text-[12px] font-medium transition-all ' +
                      (handRaised
                        ? 'bg-attention/20 text-[#FEC84B]'
                        : 'text-[#98A2B3] hover:-translate-y-0.5 hover:bg-white/[0.05] hover:text-white')
                    }
                  >
                    <Hand size={16} strokeWidth={1.9} aria-hidden="true" />
                    <span className="mt-0.5">{handRaised ? 'Hand raised' : 'Raise hand'}</span>
                  </button>
        
                  <button
                    type="button"
                    onClick={() => setQuestionsOpen(true)}
                    className="focus-ring flex h-11 min-w-[62px] flex-col items-center justify-center rounded-[8px] px-2 text-[12px] font-medium text-[#98A2B3] transition-all hover:-translate-y-0.5 hover:bg-white/[0.05] hover:text-white"
                  >
                    <MessageCircleQuestion size={16} strokeWidth={1.9} aria-hidden="true" />
                    <span className="mt-0.5">Ask</span>
                  </button>
        
                  <span className="mx-0.5 h-7 w-px bg-white/10" />
        
                  <button
                    type="button"
                    onClick={() => setMicOn((value) => !value)}
                    aria-pressed={micOn}
                    className={'focus-ring grid h-11 w-11 place-items-center rounded-[8px] transition-colors ' + (micOn ? 'bg-white/10 text-white' : 'text-[#667085] hover:bg-white/[0.05]')}
                    aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
                  >
                    <Mic size={16} strokeWidth={1.9} />
                  </button>

                </div>
              </div>
        
      ) : null}


      <QuestionSheet
        open={!classroom && !item.serverBacked && questionsOpen}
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
