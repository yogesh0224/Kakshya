// Live Audio Mesh: P2P and cross-tab WebRTC audio voice transmission
// Connects teacher and students, transmitting voice seamlessly across all participants.

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
]

export class LiveAudioMesh {
  constructor() {
    this.classId = null
    this.peerId = null
    this.peerName = null
    this.peerRole = 'student' // 'teacher' | 'student'
    this.isMuted = true
    this.localStream = null
    this.localAudioTrack = null
    this.peerConnections = new Map() // peerId -> RTCPeerConnection
    this.remoteStreams = new Map() // peerId -> MediaStream
    this.remoteAudioElements = new Map() // peerId -> HTMLAudioElement
    this.peerList = new Map() // peerId -> { id, name, role, isMuted, isSpeaking }
    this.listeners = {
      peersChange: new Set(),
      speakingChange: new Set(),
      audioStateChange: new Set(),
      error: new Set(),
    }
    this.broadcastChannel = null
    this.audioContext = null
    this.analyser = null
    this.speakingInterval = null
    this.boundHandleStorage = this.handleStorageEvent.bind(this)
  }

  isSupported() {
    if (typeof window === 'undefined') return false
    return Boolean(
      window.navigator?.mediaDevices?.getUserMedia ||
      typeof window.RTCPeerConnection !== 'undefined'
    )
  }

  joinRoom({ classId, peerId, name = 'Participant', role = 'student', existingStream = null }) {
    if (!classId || !peerId) return
    this.classId = classId
    this.peerId = String(peerId)
    this.peerName = String(name)
    this.peerRole = role

    // Setup BroadcastChannel for reliable sub-millisecond local cross-tab audio signaling
    if (typeof window !== 'undefined' && typeof window.BroadcastChannel !== 'undefined') {
      try {
        this.broadcastChannel = new window.BroadcastChannel('kakshya:live-audio:' + classId)
        this.broadcastChannel.onmessage = (event) => this.handleSignalingMessage(event.data)
      } catch (err) {
        console.warn('BroadcastChannel not available, falling back to storage signaling:', err)
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.boundHandleStorage)
    }

    if (existingStream) {
      this.attachLocalStream(existingStream)
    }

    // Broadcast presence to all other peers in the room
    this.sendSignalingMessage({
      type: 'peer-join',
      peerId: this.peerId,
      name: this.peerName,
      role: this.peerRole,
      isMuted: this.isMuted,
    })

    this.notifyPeers()
  }

  attachLocalStream(stream) {
    if (!stream) return
    this.localStream = stream
    const audioTrack = stream.getAudioTracks()[0]
    if (audioTrack) {
      this.localAudioTrack = audioTrack
      this.isMuted = !audioTrack.enabled
      this.setupSpeakingDetector(stream)

      // Add or update track in all existing peer connections
      for (const [peerId, pc] of this.peerConnections.entries()) {
        if (pc.signalingState === 'closed') continue
        const senders = pc.getSenders()
        const audioSender = senders.find((s) => s.track && s.track.kind === 'audio')
        if (audioSender) {
          try {
            audioSender.replaceTrack(audioTrack)
          } catch (err) {
            console.warn('Failed replacing audio track for peer', peerId, err)
          }
        } else {
          try {
            pc.addTrack(audioTrack, this.localStream)
            this.createOfferForPeer(peerId)
          } catch (err) {
            console.warn('Failed adding audio track to peer', peerId, err)
          }
        }
      }
    }
  }

  async startAudio() {
    if (typeof window === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
      throw new Error('Audio devices not supported in this environment.')
    }

    try {
      if (this.localAudioTrack) {
        this.localAudioTrack.enabled = true
        this.isMuted = false
        this.sendMuteState(false)
        this.notifyAudioState()
        return this.localStream
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })

      this.attachLocalStream(stream)
      this.isMuted = false
      this.sendMuteState(false)
      this.notifyAudioState()
      return stream
    } catch (err) {
      console.warn('Could not start local microphone:', err)
      this.emitError(err)
      throw err
    }
  }

  stopAudio() {
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop())
      this.localStream = null
      this.localAudioTrack = null
    }
    this.isMuted = true
    this.sendMuteState(true)
    this.notifyAudioState()
  }

  setMuted(muted) {
    this.isMuted = Boolean(muted)
    if (this.localAudioTrack) {
      this.localAudioTrack.enabled = !this.isMuted
    }
    this.sendMuteState(this.isMuted)
    this.notifyAudioState()
  }

  toggleMute() {
    if (!this.localAudioTrack) {
      return this.startAudio()
    }
    this.setMuted(!this.isMuted)
    return Promise.resolve(this.localStream)
  }

  sendMuteState(isMuted) {
    this.sendSignalingMessage({
      type: 'peer-mute-change',
      peerId: this.peerId,
      isMuted,
    })
  }

  handleSignalingMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.peerId === this.peerId) return

    switch (msg.type) {
      case 'peer-join': {
        this.peerList.set(msg.peerId, {
          id: msg.peerId,
          name: msg.name,
          role: msg.role || 'student',
          isMuted: Boolean(msg.isMuted),
          isSpeaking: false,
        })
        this.notifyPeers()

        // Reply with our presence so the joining peer knows about us
        this.sendSignalingMessage({
          type: 'peer-presence',
          toPeerId: msg.peerId,
          peerId: this.peerId,
          name: this.peerName,
          role: this.peerRole,
          isMuted: this.isMuted,
        })

        // Initiate WebRTC connection: polite peer pattern
        // The peer with alphabetically lower peerId will initiate the offer
        if (this.peerId < msg.peerId) {
          this.createOfferForPeer(msg.peerId)
        }
        break
      }

      case 'peer-presence': {
        if (msg.toPeerId && msg.toPeerId !== this.peerId) return
        this.peerList.set(msg.peerId, {
          id: msg.peerId,
          name: msg.name,
          role: msg.role || 'student',
          isMuted: Boolean(msg.isMuted),
          isSpeaking: false,
        })
        this.notifyPeers()

        if (this.peerId < msg.peerId) {
          this.createOfferForPeer(msg.peerId)
        }
        break
      }

      case 'peer-mute-change': {
        const peer = this.peerList.get(msg.peerId)
        if (peer) {
          peer.isMuted = Boolean(msg.isMuted)
          this.notifyPeers()
        }
        break
      }

      case 'peer-leave': {
        this.removePeer(msg.peerId)
        break
      }

      case 'webrtc-offer': {
        if (msg.toPeerId !== this.peerId) return
        this.handleRemoteOffer(msg.fromPeerId, msg.sdp)
        break
      }

      case 'webrtc-answer': {
        if (msg.toPeerId !== this.peerId) return
        this.handleRemoteAnswer(msg.fromPeerId, msg.sdp)
        break
      }

      case 'webrtc-ice': {
        if (msg.toPeerId !== this.peerId) return
        this.handleRemoteIce(msg.fromPeerId, msg.candidate)
        break
      }

      default:
        break
    }
  }

  handleStorageEvent(event) {
    if (!event.key || !event.key.startsWith('kakshya:live-audio-signal:' + this.classId)) return
    if (!event.newValue) return
    try {
      const msg = JSON.parse(event.newValue)
      this.handleSignalingMessage(msg)
    } catch {
      // ignore
    }
  }

  sendSignalingMessage(msg) {
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(msg)
      } catch (err) {
        console.warn('Failed broadcasting audio signal:', err)
      }
    }

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const key = 'kakshya:live-audio-signal:' + this.classId + ':' + Date.now() + Math.random().toString(36).slice(2, 6)
        window.localStorage.setItem(key, JSON.stringify(msg))
        // Auto remove ephemeral signal after 1.5s
        setTimeout(() => window.localStorage.removeItem(key), 1500)
      } catch {
        // storage quota exceeded or unavailable
      }
    }
  }

  getOrCreatePeerConnection(peerId) {
    if (this.peerConnections.has(peerId)) {
      return this.peerConnections.get(peerId)
    }

    if (typeof window === 'undefined' || typeof window.RTCPeerConnection === 'undefined') {
      return null
    }

    const pc = new window.RTCPeerConnection({ iceServers: ICE_SERVERS })
    this.peerConnections.set(peerId, pc)

    // Add local tracks if we have any
    if (this.localAudioTrack && this.localStream) {
      try {
        pc.addTrack(this.localAudioTrack, this.localStream)
      } catch (err) {
        console.warn('Could not add local audio track:', err)
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignalingMessage({
          type: 'webrtc-ice',
          fromPeerId: this.peerId,
          toPeerId: peerId,
          candidate: event.candidate,
        })
      }
    }

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams
      if (remoteStream) {
        this.remoteStreams.set(peerId, remoteStream)
        this.playRemoteStream(peerId, remoteStream)
      }
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(peerId)
      }
    }

    return pc
  }

  async createOfferForPeer(peerId) {
    const pc = this.getOrCreatePeerConnection(peerId)
    if (!pc) return

    try {
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.sendSignalingMessage({
        type: 'webrtc-offer',
        fromPeerId: this.peerId,
        toPeerId: peerId,
        sdp: offer,
      })
    } catch (err) {
      console.warn('Failed creating WebRTC offer for', peerId, err)
    }
  }

  async handleRemoteOffer(fromPeerId, sdp) {
    const pc = this.getOrCreatePeerConnection(fromPeerId)
    if (!pc) return

    try {
      await pc.setRemoteDescription(new window.RTCSessionDescription(sdp))
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      this.sendSignalingMessage({
        type: 'webrtc-answer',
        fromPeerId: this.peerId,
        toPeerId: fromPeerId,
        sdp: answer,
      })
    } catch (err) {
      console.warn('Failed handling remote offer from', fromPeerId, err)
    }
  }

  async handleRemoteAnswer(fromPeerId, sdp) {
    const pc = this.peerConnections.get(fromPeerId)
    if (!pc || pc.signalingState === 'closed') return

    try {
      await pc.setRemoteDescription(new window.RTCSessionDescription(sdp))
    } catch (err) {
      console.warn('Failed handling remote answer from', fromPeerId, err)
    }
  }

  async handleRemoteIce(fromPeerId, candidate) {
    const pc = this.peerConnections.get(fromPeerId)
    if (!pc || pc.signalingState === 'closed') return

    try {
      await pc.addIceCandidate(new window.RTCIceCandidate(candidate))
    } catch (err) {
      console.warn('Failed adding ICE candidate from', fromPeerId, err)
    }
  }

  playRemoteStream(peerId, stream) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return

    let audioEl = this.remoteAudioElements.get(peerId)
    if (!audioEl) {
      audioEl = document.createElement('audio')
      audioEl.autoplay = true
      audioEl.playsInline = true
      audioEl.style.display = 'none'
      audioEl.dataset.peerId = peerId
      document.body.appendChild(audioEl)
      this.remoteAudioElements.set(peerId, audioEl)
    }

    audioEl.srcObject = stream
    audioEl.play().catch((err) => {
      console.warn('Remote audio autoplay blocked or deferred:', err)
    })
  }

  setupSpeakingDetector(stream) {
    if (typeof window === 'undefined' || !window.AudioContext && !window.webkitAudioContext) return

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      this.audioContext = new AudioCtx()
      const source = this.audioContext.createMediaStreamSource(stream)
      this.analyser = this.audioContext.createAnalyser()
      this.analyser.fftSize = 256
      source.connect(this.analyser)

      const bufferLength = this.analyser.frequencyBinCount
      const dataArray = new Uint8Array(bufferLength)

      if (this.speakingInterval) clearInterval(this.speakingInterval)
      this.speakingInterval = setInterval(() => {
        if (!this.analyser || this.isMuted) {
          this.notifySpeaking(this.peerId, false)
          return
        }

        this.analyser.getByteFrequencyData(dataArray)
        let sum = 0
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i]
        }
        const average = sum / bufferLength
        const isSpeaking = average > 18 // Audio threshold for speech
        this.notifySpeaking(this.peerId, isSpeaking)
      }, 150)
    } catch (err) {
      console.warn('Failed initializing audio speaking detector:', err)
    }
  }

  notifySpeaking(peerId, isSpeaking) {
    const peer = this.peerList.get(peerId)
    if (peer && peer.isSpeaking !== isSpeaking) {
      peer.isSpeaking = isSpeaking
      for (const listener of this.listeners.speakingChange) {
        try {
          listener(peerId, isSpeaking, this.getPeers())
        } catch {
          // ignore
        }
      }
    }
  }

  removePeer(peerId) {
    this.closePeer(peerId)
    this.peerList.delete(peerId)
    this.notifyPeers()
  }

  closePeer(peerId) {
    const pc = this.peerConnections.get(peerId)
    if (pc) {
      try {
        pc.close()
      } catch {
        // ignore
      }
      this.peerConnections.delete(peerId)
    }

    const audioEl = this.remoteAudioElements.get(peerId)
    if (audioEl) {
      try {
        audioEl.srcObject = null
        audioEl.remove()
      } catch {
        // ignore
      }
      this.remoteAudioElements.delete(peerId)
    }

    this.remoteStreams.delete(peerId)
  }

  notifyPeers() {
    const peers = this.getPeers()
    for (const listener of this.listeners.peersChange) {
      try {
        listener(peers)
      } catch {
        // ignore
      }
    }
  }

  notifyAudioState() {
    const state = {
      isMuted: this.isMuted,
      hasStream: Boolean(this.localStream),
      trackEnabled: Boolean(this.localAudioTrack?.enabled),
    }
    for (const listener of this.listeners.audioStateChange) {
      try {
        listener(state)
      } catch {
        // ignore
      }
    }
  }

  emitError(err) {
    for (const listener of this.listeners.error) {
      try {
        listener(err)
      } catch {
        // ignore
      }
    }
  }

  getPeers() {
    return Array.from(this.peerList.values())
  }

  on(event, callback) {
    if (this.listeners[event]) {
      this.listeners[event].add(callback)
    }
    return () => this.off(event, callback)
  }

  off(event, callback) {
    if (this.listeners[event]) {
      this.listeners[event].delete(callback)
    }
  }

  leaveRoom() {
    // Notify all peers we are leaving
    this.sendSignalingMessage({
      type: 'peer-leave',
      peerId: this.peerId,
    })

    if (this.speakingInterval) {
      clearInterval(this.speakingInterval)
      this.speakingInterval = null
    }

    if (this.audioContext) {
      try {
        this.audioContext.close()
      } catch {
        // ignore
      }
      this.audioContext = null
    }

    for (const peerId of Array.from(this.peerConnections.keys())) {
      this.closePeer(peerId)
    }

    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop())
      this.localStream = null
      this.localAudioTrack = null
    }

    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.close()
      } catch {
        // ignore
      }
      this.broadcastChannel = null
    }

    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.boundHandleStorage)
    }

    this.peerList.clear()
    this.peerConnections.clear()
    this.remoteStreams.clear()
    this.remoteAudioElements.clear()
  }
}

// Global mesh singleton factory
const roomMeshes = new Map()

export function getOrCreateLiveAudioMesh(classId) {
  if (!roomMeshes.has(classId)) {
    roomMeshes.set(classId, new LiveAudioMesh())
  }
  return roomMeshes.get(classId)
}

export function destroyLiveAudioMesh(classId) {
  if (roomMeshes.has(classId)) {
    const mesh = roomMeshes.get(classId)
    mesh.leaveRoom()
    roomMeshes.delete(classId)
  }
}
