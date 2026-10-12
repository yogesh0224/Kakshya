import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Hand, MessageCircle, Mic, MicOff, MonitorUp, MonitorOff,
  RefreshCw, Send, Volume2, Wifi, WifiOff,
} from 'lucide-react'
import { Room, RoomEvent, Track } from 'livekit-client'
import { getClassConversation, joinClassMedia, sendClassAction } from '../lib/realtimeClassApi'
import { mediaConnectionError, safeMediaError } from '../lib/livekitDiagnostics'

function message(error) {
  return safeMediaError(error)
}

export default function RealtimeClassroomPanel({
  sessionId,
  isTeacher = false,
  initialMicrophone = false,
  onRemoteScreenChange,
  onParticipantCount,
  controlRef = null,
  onStudentStateChange = null,
  hideStudentActions = false,
}) {
  const roomRef = useRef(null)
  const audioRef = useRef(null)
  const remoteScreenCallbackRef = useRef(onRemoteScreenChange)
  useEffect(() => { remoteScreenCallbackRef.current = onRemoteScreenChange }, [onRemoteScreenChange])
  const [retry, setRetry] = useState(0)
  const [connection, setConnection] = useState('connecting')
  const [quality, setQuality] = useState('unknown')
  const [error, setError] = useState('')
  const [communicationError, setCommunicationError] = useState('')
  const [micOn, setMicOn] = useState(false)
  const [screenOn, setScreenOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [participants, setParticipants] = useState([])
  const [comments, setComments] = useState([])
  const [self, setSelf] = useState(null)
  const [body, setBody] = useState('')
  const [kind, setKind] = useState('question')
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [microphones, setMicrophones] = useState([])
  const [speakers, setSpeakers] = useState([])
  const [microphoneId, setMicrophoneId] = useState('')
  const [speakerId, setSpeakerId] = useState('')

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      setMicrophones(devices.filter((device) => device.kind === 'audioinput'))
      setSpeakers(devices.filter((device) => device.kind === 'audiooutput'))
    } catch {
      // Device enumeration is not available on every browser.
    }
  }

  useEffect(() => {
    refreshDevices()
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices)
  }, [])

  async function switchDevice(kind, value) {
    const room = roomRef.current
    if (!room || !value) return
    setError('')
    try {
      await room.switchActiveDevice(kind, value)
      if (kind === 'audioinput') setMicrophoneId(value)
      if (kind === 'audiooutput') setSpeakerId(value)
    } catch (err) {
      setError('Could not change device: ' + message(err))
    }
  }

  const refresh = useCallback(async () => {
    if (!sessionId) return
    const data = await getClassConversation(sessionId)
    setParticipants(data.participants || [])
    setComments(data.comments || [])
    setSelf(data.self || null)
  }, [sessionId])

  useEffect(() => {
    if (!sessionId) return undefined
    let alive = true

    const tick = async () => {
      try {
        const data = await getClassConversation(sessionId)
        if (!alive) return
        setParticipants(data.participants || [])
        onParticipantCount?.((data.participants || []).filter((p) => p.online).length)
        setComments(data.comments || [])
        setSelf(data.self || null)
        setCommunicationError('')
      } catch (err) {
        if (alive) setCommunicationError('Class discussion unavailable: ' + message(err))
      }
    }
    tick()
    const timer = window.setInterval(tick, 3000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [sessionId, onParticipantCount])

  useEffect(() => {
    if (!sessionId) return undefined
    let cancelled = false
    let room = null
    const audioElements = new Map()

    function attachRemote(track) {
      if (track.kind === Track.Kind.Audio && audioRef.current && !audioElements.has(track.sid)) {
        const element = track.attach()
        element.autoplay = true
        element.playsInline = true
        audioRef.current.appendChild(element)
        audioElements.set(track.sid, { track, element })
      }
      if (track.source === Track.Source.ScreenShare) {
        remoteScreenCallbackRef.current?.(track)
      }
    }

    function detachRemote(track) {
      const entry = audioElements.get(track.sid)
      if (entry) {
        entry.track.detach(entry.element)
        entry.element.remove()
        audioElements.delete(track.sid)
      }
      if (track.source === Track.Source.ScreenShare) {
        remoteScreenCallbackRef.current?.(null)
      }
    }

    async function connect() {
      let phase = 'token'
      let mediaUrl = ''
      try {
        setConnection('connecting')
        setError('')
        const auth = await joinClassMedia(sessionId)
        if (cancelled) return
        mediaUrl = auth.url
        phase = 'signal'

        room = new Room({
          adaptiveStream: true,
          dynacast: true,
          stopLocalTrackOnUnpublish: true,
          // Match LiveKit's successful Connection Tester, which uses the
          // legacy /rtc signal path. The default single-peer mode attempts
          // /rtc/v1 first and can fail before its fallback is attempted.
          // Keep this compatibility switch until real device acceptance.
          singlePeerConnection: false,
        })
        roomRef.current = room
        room.on(RoomEvent.TrackSubscribed, attachRemote)
        room.on(RoomEvent.TrackUnsubscribed, detachRemote)
        room.on(RoomEvent.LocalTrackUnpublished, () => setScreenOn(room.localParticipant.isScreenShareEnabled))
        room.on(RoomEvent.ParticipantPermissionsChanged, () => {
          if (!room.localParticipant.permissions?.canPublish) {
            setMicOn(false)
          }
        })
        room.on(RoomEvent.Reconnecting, () => setConnection('reconnecting'))
        room.on(RoomEvent.Reconnected, () => setConnection('connected'))
        room.on(RoomEvent.ConnectionQualityChanged, (nextQuality, participant) => {
          if (participant?.isLocal) setQuality(nextQuality)
        })
        room.on(RoomEvent.Disconnected, (reason) => {
          if (cancelled || roomRef.current !== room) return
          setConnection('disconnected')
          setMicOn(false)
          setScreenOn(false)
          remoteScreenCallbackRef.current?.(null)
          setError('LiveKit disconnected (reason ' + String(reason ?? 'unknown') + '). Try reconnecting.')
        })

        await room.connect(auth.url, auth.token)
        if (cancelled) return
        for (const participant of room.remoteParticipants.values()) {
          for (const publication of participant.trackPublications.values()) {
            if (publication.isSubscribed && publication.track) attachRemote(publication.track)
          }
        }
        setConnection('connected')
        refreshDevices()
        if (isTeacher && initialMicrophone) {
          try {
            await room.localParticipant.setMicrophoneEnabled(true, {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            })
            if (!cancelled) { setMicOn(true); refreshDevices() }
          } catch (err) {
            if (!cancelled) setError('Microphone permission denied: ' + message(err))
          }
        }
        setSoundBlocked(!room.canPlaybackAudio)
      } catch (err) {
        if (!cancelled) {
          setConnection('disconnected')
          setError(mediaConnectionError(err, phase, mediaUrl))
        }
      }
    }
    connect()

    return () => {
      cancelled = true
      roomRef.current = null
      remoteScreenCallbackRef.current?.(null)
      for (const entry of audioElements.values()) {
        entry.track.detach(entry.element)
        entry.element.remove()
      }
      room?.disconnect()
    }
  }, [sessionId, isTeacher, initialMicrophone, retry])

  useEffect(() => {
    if (isTeacher || !self || self.can_speak || !micOn) return
    const room = roomRef.current
    if (!room) return
    room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined)
    setMicOn(false)
  }, [isTeacher, self?.can_speak, micOn])

  async function mutate(payload) {
    setBusy(true)
    setError('')
    try {
      await sendClassAction(sessionId, payload)
      await refresh()
      return true
    } catch (err) {
      setError(message(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function toggleMicrophone() {
    const room = roomRef.current
    if (!room || connection !== 'connected') return
    if (!isTeacher && !self?.can_speak) {
      setError('Raise your hand and wait for the teacher to allow your microphone.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const next = !room.localParticipant.isMicrophoneEnabled
      await room.localParticipant.setMicrophoneEnabled(next, {
        echoCancellation: true, noiseSuppression: true, autoGainControl: true,
      })
      setMicOn(room.localParticipant.isMicrophoneEnabled)
      refreshDevices()
    } catch (err) {
      setError('Microphone unavailable: ' + message(err))
    } finally {
      setBusy(false)
    }
  }

  async function toggleScreen() {
    const room = roomRef.current
    if (!isTeacher || !room || connection !== 'connected') return
    setBusy(true)
    setError('')
    try {
      await room.localParticipant.setScreenShareEnabled(
        !room.localParticipant.isScreenShareEnabled,
        { audio: false },
      )
      setScreenOn(room.localParticipant.isScreenShareEnabled)
    } catch (err) {
      setError('Screen sharing was cancelled or blocked: ' + message(err))
    } finally {
      setBusy(false)
    }
  }

  async function unlockAudio() {
    if (!roomRef.current) return
    try {
      await roomRef.current.startAudio()
      setSoundBlocked(false)
    } catch (err) {
      setError(message(err))
    }
  }

  async function submit(event) {
    event.preventDefault()
    const text = body.trim()
    if (!text) return
    const ok = await mutate({ action: 'comment', kind, body: text })
    if (ok) setBody('')
  }

  // The student's bottom dock controls this panel's LiveKit room.
  // Keep the panel mounted when its drawer is closed to preserve audio.
  useEffect(() => {
    if (!controlRef) return undefined
    controlRef.current = {
      toggleHand: () => mutate({ action: 'hand', raised: !self?.hand_raised }),
      toggleMicrophone,
      enableAudio: unlockAudio,
      reconnect: () => setRetry((value) => value + 1),
    }
    return () => { controlRef.current = null }
  })

  useEffect(() => {
    onStudentStateChange?.({
      connection,
      micOn,
      canSpeak: Boolean(self?.can_speak),
      handRaised: Boolean(self?.hand_raised),
      soundBlocked,
      busy,
      error: error || communicationError,
    })
  }, [onStudentStateChange, connection, micOn, self?.can_speak, self?.hand_raised, soundBlocked, busy, error, communicationError])

  const online = participants.filter((p) => p.online)
  return (
    <section className="flex min-h-0 flex-col gap-3 rounded-[12px] border border-white/10 bg-[#111C31] p-3 text-white">
      <div ref={audioRef} className="hidden" aria-hidden="true" />
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[12px] font-semibold">
          {connection === 'connected' ? <Wifi size={15} className="text-[#6CE9A6]" /> : <WifiOff size={15} className="text-[#FDA29B]" />}
          Live audio · {connection}{connection === 'connected' && quality !== 'unknown' ? ' · ' + quality : ''}
        </span>
        <button type="button" aria-label="Reconnect media" onClick={() => setRetry((v) => v + 1)} className="rounded p-1 hover:bg-white/10">
          <RefreshCw size={15} />
        </button>
      </div>

      {error ? <p role="alert" className="rounded bg-red-950/70 px-2 py-2 text-[11px] leading-4 text-[#FDA29B]">{error}</p> : null}
      {communicationError ? <p role="alert" className="rounded bg-red-950/70 px-2 py-2 text-[11px] leading-4 text-[#FDA29B]">{communicationError}</p> : null}
      {soundBlocked ? (
        <button type="button" onClick={unlockAudio} className="flex items-center justify-center gap-2 rounded bg-brand px-3 py-2 text-[12px] font-semibold">
          <Volume2 size={15} /> Enable remote audio
        </button>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(isTeacher || (!hideStudentActions && self?.can_speak)) ? (
          <button
            type="button" onClick={toggleMicrophone}
            disabled={busy || connection !== 'connected'}
            aria-pressed={micOn}
            className={'flex items-center gap-1.5 rounded px-3 py-2 text-[12px] font-semibold disabled:opacity-50 ' + (micOn ? 'bg-[#155EEF]' : 'bg-white/10')}
          >
            {micOn ? <Mic size={15} /> : <MicOff size={15} />}
            {micOn ? 'Mute' : 'Speak'}
          </button>
        ) : null}

        {isTeacher ? (
          <button
            type="button" onClick={toggleScreen}
            disabled={busy || connection !== 'connected'}
            aria-pressed={screenOn}
            className={'flex items-center gap-1.5 rounded px-3 py-2 text-[12px] font-semibold disabled:opacity-50 ' + (screenOn ? 'bg-[#155EEF]' : 'bg-white/10')}
          >
            {screenOn ? <MonitorOff size={15} /> : <MonitorUp size={15} />}
            {screenOn ? 'Stop sharing' : 'Share screen'}
          </button>
        ) : !hideStudentActions ? (
          <button
            type="button" disabled={busy}
            onClick={() => mutate({ action: 'hand', raised: !self?.hand_raised })}
            className={'flex items-center gap-1.5 rounded px-3 py-2 text-[12px] font-semibold disabled:opacity-50 ' + (self?.hand_raised ? 'bg-[#155EEF]' : 'bg-white/10')}
          >
            <Hand size={15} /> {self?.hand_raised ? 'Lower hand' : 'Raise hand'}
          </button>
        ) : null}
      </div>

      <div className="grid gap-2">
        <label className="text-[11px] text-[#D0D5DD]">
          Microphone input
          <select
            aria-label="Microphone device" value={microphoneId}
            onChange={(event) => switchDevice('audioinput', event.target.value)}
            disabled={connection !== 'connected'}
            className="mt-1 block w-full rounded bg-white/10 px-2 py-1.5 text-[11px] text-white disabled:opacity-50"
          >
            <option value="" className="text-black">System default</option>
            {microphones.map((device, index) => (
              <option key={device.deviceId || index} value={device.deviceId} className="text-black">
                {device.label || 'Microphone ' + (index + 1)}
              </option>
            ))}
          </select>
        </label>
        {speakers.length > 0 ? (
          <label className="text-[11px] text-[#D0D5DD]">
            Speaker output (browser support varies)
            <select
              aria-label="Speaker device" value={speakerId}
              onChange={(event) => switchDevice('audiooutput', event.target.value)}
              disabled={connection !== 'connected'}
              className="mt-1 block w-full rounded bg-white/10 px-2 py-1.5 text-[11px] text-white disabled:opacity-50"
            >
              <option value="" className="text-black">System default</option>
              {speakers.map((device, index) => (
                <option key={device.deviceId || index} value={device.deviceId} className="text-black">
                  {device.label || 'Speaker ' + (index + 1)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <div>
        <h3 className="mb-2 text-[12px] font-semibold">Participants · {online.length} online</h3>
        <div className="max-h-[160px] space-y-1 overflow-y-auto">
          {online.map((p) => (
            <div key={p.user_id} className="flex items-center justify-between gap-2 rounded bg-white/[0.04] px-2 py-1.5">
              <span className="truncate text-[11px]">{p.name} {p.hand_raised ? '✋' : ''}</span>
              {isTeacher && !p.is_teacher && p.user_id !== self?.user_id ? (
                <button
                  type="button" disabled={busy}
                  onClick={() => mutate({ action: 'speak', user_id: p.user_id, allowed: !p.can_speak })}
                  className="shrink-0 text-[10px] font-semibold text-[#A9C7FF] disabled:opacity-50"
                >
                  {p.can_speak ? 'Revoke mic' : 'Allow mic'}
                </button>
              ) : p.can_speak ? <span className="text-[10px] text-[#6CE9A6]">Can speak</span> : null}
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold"><MessageCircle size={14} /> Class comments & questions</h3>
        <div role="log" aria-live="polite" className="max-h-[230px] space-y-2 overflow-y-auto">
          {comments.map((c) => (
            <div key={c.id} className="rounded bg-white/[0.04] px-2 py-1.5">
              <p className="text-[10px] font-semibold text-[#A9C7FF]">{c.author_name} · {c.kind}</p>
              <p className="break-words text-[11px] leading-4">{c.body}</p>
              {isTeacher && c.kind === 'question' && !c.answered_at ? (
                <button type="button" disabled={busy} onClick={() => mutate({ action: 'answer', comment_id: c.id })} className="mt-1 text-[10px] text-[#6CE9A6]">
                  Mark answered
                </button>
              ) : c.answered_at ? <span className="text-[10px] text-[#6CE9A6]">Answered</span> : null}
            </div>
          ))}
          {!comments.length ? <p className="text-[11px] text-[#98A2B3]">No comments yet.</p> : null}
        </div>
      </div>

      <form onSubmit={submit} className="space-y-2">
        <div className="flex gap-2">
          <select aria-label="Message type" value={kind} onChange={(e) => setKind(e.target.value)} className="min-w-0 rounded bg-white/10 px-2 py-1.5 text-[11px]">
            <option value="question" className="text-black">Question</option>
            <option value="comment" className="text-black">Comment</option>
          </select>
          <input
            aria-label="Live message"
            maxLength={1000} value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Ask or comment…"
            className="min-w-0 flex-1 rounded bg-white/10 px-2 py-1.5 text-[11px] outline-none"
          />
          <button aria-label="Send message" type="submit" disabled={busy || !body.trim()} className="rounded bg-brand px-2 disabled:opacity-40">
            <Send size={15} />
          </button>
        </div>
      </form>
    </section>
  )
}
