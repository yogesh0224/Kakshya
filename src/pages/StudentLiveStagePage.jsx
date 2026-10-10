import { useEffect, useMemo, useState } from 'react'
import {
  Hand,
  MessageCircleQuestion,
  Mic,
  Send,
  X,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getStudentClass } from '../data/studentExperience'
import { TeachingContextSurface } from '../components/TeachingContextSurface'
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
import { useLiveClassMedia } from '../lib/liveMedia'
import {
  fetchLiveComments,
  fetchLiveParticipants,
  fetchMediaAccess,
  hydrateActiveLiveRoom,
  postLiveComment,
  updateLiveParticipantSelf,
} from '../lib/teachingApi'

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

function DiscussionSheet({
  open,
  comments,
  messageText,
  setMessageText,
  messageKind,
  setMessageKind,
  onSend,
  onClose,
}) {
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-50 flex items-end bg-black/40 lg:items-center lg:justify-center lg:px-4">
      <div className="live-sheet-enter w-full rounded-t-[16px] border border-line bg-white p-4 shadow-[0_-12px_40px_rgba(16,24,40,0.18)] lg:max-w-[560px] lg:rounded-[16px]">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-ink">Class discussion</p>
            <p className="mt-0.5 text-[12px] text-muted">Comment without interrupting, or mark a message as a question.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close discussion"
            className="ui-icon-button focus-ring rounded-control text-muted hover:bg-subtle"
          >
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>

        <div className="mt-4 max-h-[260px] space-y-2 overflow-y-auto">
          {comments.length ? comments.map((comment) => (
            <div key={comment.id} className="rounded-row border border-line bg-[#FCFDFE] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[11px] font-semibold text-ink">{comment.authorName || 'Student'}</p>
                <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-semibold text-muted">
                  {comment.kind === 'question' ? 'Question' : 'Comment'}
                </span>
              </div>
              <p className="mt-1.5 text-[12px] leading-[17px] text-[#42516A]">{comment.body}</p>
              {comment.kind === 'question' ? (
                <p className="mt-1 text-[10px] font-semibold text-muted">
                  {comment.resolved ? 'Answered' : 'Waiting for teacher'}
                </p>
              ) : null}
            </div>
          )) : (
            <div className="rounded-row border border-dashed border-line px-3 py-6 text-center">
              <p className="text-[12px] font-medium text-ink">No messages yet</p>
              <p className="mt-1 text-[12px] text-muted">You can comment or ask a question while following the class.</p>
            </div>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMessageKind('comment')}
            className={'focus-ring rounded-full px-3 py-1.5 text-[11px] font-semibold ' + (messageKind === 'comment' ? 'bg-brand text-white' : 'bg-subtle text-[#42516A]')}
          >
            Comment
          </button>
          <button
            type="button"
            onClick={() => setMessageKind('question')}
            className={'focus-ring rounded-full px-3 py-1.5 text-[11px] font-semibold ' + (messageKind === 'question' ? 'bg-brand text-white' : 'bg-subtle text-[#42516A]')}
          >
            Question
          </button>
        </div>

        <div className="mt-2 flex gap-2">
          <input
            value={messageText}
            onChange={(event) => setMessageText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onSend()
            }}
            placeholder={messageKind === 'question' ? 'Ask a question…' : 'Write a comment…'}
            className="ui-control ui-control-md focus-ring min-w-0 flex-1 placeholder:text-muted"
          />
          <button
            type="button"
            onClick={onSend}
            disabled={!messageText.trim()}
            className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={14.5} strokeWidth={1.9} />
            Send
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
  const [discussionOpen, setDiscussionOpen] = useState(false)
  const [comments, setComments] = useState([])
  const [messageText, setMessageText] = useState('')
  const [messageKind, setMessageKind] = useState('comment')
  const [micOn, setMicOn] = useState(false)
  const [mediaAccess, setMediaAccess] = useState(null)
  const [mediaError, setMediaError] = useState('')
  const [ownParticipant, setOwnParticipant] = useState(null)
  const [roomState, setRoomState] = useState(() => getLiveRoomState(classId))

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

  const media = useLiveClassMedia({
    access: mediaAccess,
    enabled: !classroom && Boolean(mediaAccess),
    microphoneInitiallyEnabled: false,
  })

  useEffect(() => {
    if (classroom || !item?.serverBacked || !liveSessionId) {
      setMediaAccess(null)
      return undefined
    }

    let active = true
    fetchMediaAccess(liveSessionId).then((result) => {
      if (!active) return
      if (!result.ok || !result.access) {
        setMediaError(result.error || 'Could not join classroom audio.')
        return
      }
      setMediaAccess(result.access)
      setOwnParticipant(result.participant || null)
      setMediaError('')
    })

    return () => {
      active = false
    }
  }, [classroom, item?.serverBacked, liveSessionId])

  useEffect(() => {
    if (media.error) setMediaError(media.error)
  }, [media.error])

  useEffect(() => {
    if (!session?.userId || !liveSessionId || classroom) return undefined

    if (item?.serverBacked) {
      updateLiveParticipantSelf(liveSessionId, { present: true })
      const heartbeat = window.setInterval(() => {
        updateLiveParticipantSelf(liveSessionId, { present: true })
      }, 15000)

      return () => {
        window.clearInterval(heartbeat)
        updateLiveParticipantSelf(liveSessionId, { present: false })
      }
    }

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
  }, [classId, liveSessionId, session?.userId, session?.name, handRaised, item?.serverBacked, classroom])

  useEffect(() => {
    if (!session?.userId || !liveSessionId || classroom) return undefined

    if (item?.serverBacked) {
      let active = true

      async function refreshClassroom() {
        const [participantResult, commentResult] = await Promise.all([
          fetchLiveParticipants(liveSessionId),
          fetchLiveComments(liveSessionId),
        ])
        if (!active) return

        if (participantResult.ok) {
          const mine = participantResult.participants.find(
            (participant) => participant.userId === String(session.userId),
          )
          if (mine) {
            setOwnParticipant(mine)
            setHandRaised(mine.handRaised)
          }
        }
        if (commentResult.ok) setComments(commentResult.comments)
      }

      refreshClassroom()
      const timer = window.setInterval(refreshClassroom, 2000)
      return () => {
        active = false
        window.clearInterval(timer)
      }
    }

    const signal = roomState?.participantSignals?.[session.userId]
    if (typeof signal?.handRaised === 'boolean') setHandRaised(signal.handRaised)

    if (Array.isArray(roomState?.questions)) {
      setComments(
        roomState.questions.map((question) => ({
          id: question.id,
          kind: 'question',
          body: question.text,
          authorId: question.userId,
          authorName: question.name || 'Student',
          resolved: Boolean(question.answered),
        })),
      )
    }
    return undefined
  }, [
    liveSessionId,
    classroom,
    item?.serverBacked,
    session?.userId,
    roomState?.participantSignals,
    roomState?.questions,
  ])

  useEffect(() => {
    if (ownParticipant?.speakingAllowed || !micOn) return
    media.setMicrophoneEnabled(false)
    setMicOn(false)
  }, [ownParticipant?.speakingAllowed, micOn, media.setMicrophoneEnabled])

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

  async function sendDiscussionMessage() {
    const body = messageText.trim()
    if (!body || !liveSessionId) return

    if (item?.serverBacked) {
      const result = await postLiveComment(liveSessionId, {
        kind: messageKind,
        body,
      })
      if (!result.ok) {
        setMediaError(result.error || 'Could not send this message.')
        return
      }
      if (result.comment) {
        setComments((current) => [...current, result.comment])
      }
    } else if (messageKind === 'question') {
      const question = {
        id: 'q-' + Date.now(),
        text: body,
        time: 'just now',
        userId: session?.userId || 'student',
        name: session?.name || 'Student',
      }
      addLiveQuestion(classId, question, liveSessionId)
      setComments((current) => [
        ...current,
        {
          id: question.id,
          kind: 'question',
          body,
          authorId: question.userId,
          authorName: question.name,
          resolved: false,
        },
      ])
    } else {
      setComments((current) => [
        ...current,
        {
          id: 'comment-' + Date.now(),
          kind: 'comment',
          body,
          authorId: session?.userId || 'student',
          authorName: session?.name || 'Student',
          resolved: false,
        },
      ])
    }

    setMessageText('')
  }

  async function toggleHand() {
    if (!liveSessionId) return
    const next = !handRaised

    if (item?.serverBacked) {
      const result = await updateLiveParticipantSelf(liveSessionId, {
        handRaised: next,
        present: true,
      })
      if (!result.ok) {
        setMediaError(result.error || 'Could not update hand raise.')
        return
      }
      setOwnParticipant(result.participant)
      setHandRaised(Boolean(result.participant?.handRaised))
      return
    }

    setHandRaised(next)
  }

  async function toggleStudentMicrophone() {
    if (!ownParticipant?.speakingAllowed) return
    const next = !micOn
    const result = await media.setMicrophoneEnabled(next)
    if (!result.ok) {
      setMediaError(result.error || 'Could not change microphone state.')
      return
    }
    setMediaError('')
    setMicOn(next)
  }

  function leaveClass() {
    if (session?.userId && liveSessionId) {
      if (item?.serverBacked) {
        updateLiveParticipantSelf(liveSessionId, { present: false })
      } else {
        removeLiveParticipantSignal(classId, session.userId, liveSessionId)
      }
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
            <h1 className="truncate text-[13px] font-semibold">{item.title}</h1>
          </div>
          <p className="mt-0.5 truncate text-[12px] text-[#98A2B3]">{item.teacher}</p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={leaveClass}
            className="focus-ring rounded-[7px] px-2.5 py-1.5 text-[12px] font-semibold text-[#D0D5DD] hover:bg-white/[0.05]"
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
            <TeacherPresence teacher={item.teacher} />
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1.5 text-[12px] font-semibold text-success-strong">
              <span className="live-follow-dot h-1.5 w-1.5 rounded-full bg-success" />
              Following
            </span>
          </div>
        </div>

        {mediaError ? (
          <div role="alert" className="mx-3 mt-2 rounded-control border border-danger/20 bg-danger-soft px-3 py-2 text-[12px] font-medium text-danger">
            {mediaError}
          </div>
        ) : null}
        {media.audioPlaybackBlocked ? (
          <button
            type="button"
            onClick={media.resumeAudio}
            className="mx-3 mt-2 rounded-control border border-brand/20 bg-brand-soft px-3 py-2 text-left text-[12px] font-semibold text-brand"
          >
            Tap to hear the live class
          </button>
        ) : null}

        <div className="min-h-0 flex-1 p-2 sm:p-3">
          <div className="h-full min-h-0 overflow-auto rounded-[10px] bg-[#DDE4EE]">
            <div
              key={mode + ':' + (activeResource?.id || 'none') + ':' + page}
              className="live-stage-swap relative flex min-h-full items-start justify-center p-2 sm:p-3"
            >
              {mode === 'whiteboard' ? (
                <WhiteboardFollowStage
                  name={roomState?.board?.name || 'Whiteboard'}
                  overlay={stageAnnotationLayer}
                />
              ) : mode === 'screen' ? (
                <LiveScreenShare
                  track={media.remoteScreenTrack}
                  title="Teacher shared screen"
                  emptyTitle="Waiting for the shared screen"
                  emptyDetail="The teacher has switched to screen share; the media track is connecting."
                />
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
              onClick={() => setDiscussionOpen(true)}
              className="focus-ring flex h-11 min-w-[72px] flex-col items-center justify-center rounded-[8px] px-2 text-[12px] font-medium text-[#98A2B3] transition-all hover:-translate-y-0.5 hover:bg-white/[0.05] hover:text-white"
            >
              <MessageCircleQuestion size={16} strokeWidth={1.9} aria-hidden="true" />
              <span className="mt-0.5">Discuss</span>
            </button>

            {ownParticipant?.speakingAllowed ? (
              <>
                <span className="mx-0.5 h-7 w-px bg-white/10" />
                <button
                  type="button"
                  onClick={toggleStudentMicrophone}
                  aria-pressed={micOn}
                  className={'focus-ring flex h-11 min-w-[66px] flex-col items-center justify-center rounded-[8px] px-2 text-[11px] font-semibold transition-colors ' + (micOn ? 'bg-success/20 text-[#6CE9A6]' : 'bg-white/10 text-white')}
                  aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
                >
                  <Mic size={16} strokeWidth={1.9} />
                  <span className="mt-0.5">{micOn ? 'Speaking' : 'Mic allowed'}</span>
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <DiscussionSheet
        open={!classroom && discussionOpen}
        comments={comments}
        messageText={messageText}
        setMessageText={setMessageText}
        messageKind={messageKind}
        setMessageKind={setMessageKind}
        onSend={sendDiscussionMessage}
        onClose={() => setDiscussionOpen(false)}
      />
    </div>
  )
}

export default StudentLiveStagePage
