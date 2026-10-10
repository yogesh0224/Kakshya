import { useCallback, useEffect, useRef, useState } from 'react'
import { Room, RoomEvent, Track } from 'livekit-client'

function removeElement(element) {
  try {
    element?.remove?.()
  } catch {
    // Best effort cleanup.
  }
}

function participantCount(room) {
  return room ? room.remoteParticipants.size + 1 : 0
}

export function useLiveClassMedia({
  access,
  enabled = true,
  microphoneInitiallyEnabled = false,
  onScreenShareEnded = null,
}) {
  const roomRef = useRef(null)
  const audioElementsRef = useRef(new Map())
  const initialMicrophoneRef = useRef(Boolean(microphoneInitiallyEnabled))
  const mountedRef = useRef(true)
  const [connectionState, setConnectionState] = useState('idle')
  const [error, setError] = useState('')
  const [localScreenTrack, setLocalScreenTrack] = useState(null)
  const [remoteScreenTrack, setRemoteScreenTrack] = useState(null)
  const [remoteScreenIdentity, setRemoteScreenIdentity] = useState('')
  const [connectedParticipants, setConnectedParticipants] = useState(0)
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false)

  const refreshParticipantCount = useCallback(() => {
    if (!mountedRef.current) return
    setConnectedParticipants(participantCount(roomRef.current))
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!enabled || !access?.url || !access?.token) return undefined

    let cancelled = false
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    })
    roomRef.current = room
    setError('')
    setConnectionState('connecting')

    function attachRemoteTrack(track, publication, participant) {
      if (track.source === Track.Source.ScreenShare) {
        setRemoteScreenTrack(track)
        setRemoteScreenIdentity(participant?.identity || '')
        return
      }

      if (track.kind === Track.Kind.Audio) {
        const element = track.attach()
        element.autoplay = true
        element.playsInline = true
        element.dataset.kakshyaLiveAudio = participant?.identity || ''
        document.body.appendChild(element)
        audioElementsRef.current.set(track.sid, element)
      }
    }

    function detachRemoteTrack(track) {
      const element = audioElementsRef.current.get(track.sid)
      if (element) {
        track.detach(element)
        removeElement(element)
        audioElementsRef.current.delete(track.sid)
      }
      if (track === remoteScreenTrack || track.source === Track.Source.ScreenShare) {
        setRemoteScreenTrack(null)
        setRemoteScreenIdentity('')
      }
    }

    function localTrackUnpublished(publication) {
      if (publication?.source !== Track.Source.ScreenShare) return
      setLocalScreenTrack(null)
      onScreenShareEnded?.()
    }

    room
      .on(RoomEvent.TrackSubscribed, attachRemoteTrack)
      .on(RoomEvent.TrackUnsubscribed, detachRemoteTrack)
      .on(RoomEvent.ParticipantConnected, refreshParticipantCount)
      .on(RoomEvent.ParticipantDisconnected, refreshParticipantCount)
      .on(RoomEvent.Reconnecting, () => setConnectionState('reconnecting'))
      .on(RoomEvent.Reconnected, () => setConnectionState('connected'))
      .on(RoomEvent.Disconnected, () => setConnectionState('disconnected'))
      .on(RoomEvent.AudioPlaybackStatusChanged, () => {
        setAudioPlaybackBlocked(!room.canPlayAudio)
      })
      .on(RoomEvent.LocalTrackUnpublished, localTrackUnpublished)

    async function connect() {
      try {
        await room.connect(access.url, access.token, { autoSubscribe: true })
        if (cancelled) {
          room.disconnect()
          return
        }

        refreshParticipantCount()
        setConnectionState('connected')

        if (initialMicrophoneRef.current && access.canPublishMicrophone) {
          await room.localParticipant.setMicrophoneEnabled(true, {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          })
        }

        try {
          await room.startAudio()
          setAudioPlaybackBlocked(!room.canPlayAudio)
        } catch {
          setAudioPlaybackBlocked(true)
        }
      } catch (connectError) {
        if (!cancelled) {
          setError(connectError?.message || 'Could not connect to the classroom audio service.')
          setConnectionState('error')
        }
      }
    }

    connect()

    return () => {
      cancelled = true
      room
        .off(RoomEvent.TrackSubscribed, attachRemoteTrack)
        .off(RoomEvent.TrackUnsubscribed, detachRemoteTrack)
        .off(RoomEvent.ParticipantConnected, refreshParticipantCount)
        .off(RoomEvent.ParticipantDisconnected, refreshParticipantCount)
        .off(RoomEvent.LocalTrackUnpublished, localTrackUnpublished)
      audioElementsRef.current.forEach(removeElement)
      audioElementsRef.current.clear()
      room.disconnect()
      if (roomRef.current === room) roomRef.current = null
      setLocalScreenTrack(null)
      setRemoteScreenTrack(null)
      setRemoteScreenIdentity('')
    }
  }, [
    access?.url,
    access?.token,
    access?.identity,
    enabled,
    onScreenShareEnded,
    refreshParticipantCount,
  ])

  const setMicrophoneEnabled = useCallback(async (enabledValue) => {
    const room = roomRef.current
    if (!room) return { ok: false, error: 'Classroom audio is not connected yet.' }

    try {
      await room.localParticipant.setMicrophoneEnabled(Boolean(enabledValue), {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      })
      return { ok: true, enabled: Boolean(enabledValue) }
    } catch (mediaError) {
      return {
        ok: false,
        error: mediaError?.message || 'Kakshya could not change the microphone state.',
      }
    }
  }, [])

  const setScreenShareEnabled = useCallback(async (enabledValue) => {
    const room = roomRef.current
    if (!room) return { ok: false, error: 'Classroom media is not connected yet.' }
    if (!access?.canShareScreen) {
      return { ok: false, error: 'Screen sharing is not allowed for this participant.' }
    }

    try {
      await room.localParticipant.setScreenShareEnabled(Boolean(enabledValue), {
        audio: false,
      })
      const publication = room.localParticipant.getTrackPublication(Track.Source.ScreenShare)
      setLocalScreenTrack(enabledValue ? publication?.track || null : null)
      return { ok: true, enabled: Boolean(enabledValue) }
    } catch (mediaError) {
      return {
        ok: false,
        error: mediaError?.message || 'Kakshya could not share this screen.',
      }
    }
  }, [access?.canShareScreen])

  const resumeAudio = useCallback(async () => {
    const room = roomRef.current
    if (!room) return false
    try {
      await room.startAudio()
      setAudioPlaybackBlocked(!room.canPlayAudio)
      return room.canPlayAudio
    } catch {
      setAudioPlaybackBlocked(true)
      return false
    }
  }, [])

  return {
    room: roomRef.current,
    connectionState,
    error,
    connectedParticipants,
    audioPlaybackBlocked,
    localScreenTrack,
    remoteScreenTrack,
    remoteScreenIdentity,
    setMicrophoneEnabled,
    setScreenShareEnabled,
    resumeAudio,
  }
}
