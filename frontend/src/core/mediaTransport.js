import { Room, RoomEvent, Track } from 'livekit-client';

/**
 * Unified media transport for VYRA.
 * Uses LiveKit SFU when configured, or authenticated WebRTC signaling fallback for small rooms.
 */
export class VyraMediaTransport {
  constructor({
    mediaConfig,
    socket,
    meetingId,
    localUser,
    localStream,
    onRemoteStream,
    onRemoteStreamRemoved,
    onScreenShareTrack,
    onActiveSpeakers,
    onConnectionState
  }) {
    this.mediaConfig = mediaConfig;
    this.socket = socket;
    this.meetingId = meetingId;
    this.localUser = localUser;
    this.localStream = localStream;
    this.onRemoteStream = onRemoteStream;
    this.onRemoteStreamRemoved = onRemoteStreamRemoved;
    this.onScreenShareTrack = onScreenShareTrack;
    this.onActiveSpeakers = onActiveSpeakers;
    this.onConnectionState = onConnectionState;

    this.livekitRoom = null;
    this.peerConnections = new Map(); // socketId -> RTCPeerConnection
    this.remoteStreams = new Map(); // peerKey -> MediaStream
    this.screenStream = null;
    this.audioContext = null;
    this.speakerTimer = null;
    this.analysers = new Map();
    this.destroyed = false;
  }

  get mode() {
    return this.mediaConfig?.mode || 'webrtc-signaling-fallback';
  }

  async connect(initialPeers = []) {
    if (this.mode === 'livekit-sfu') {
      await this.#connectLiveKit();
    } else {
      await this.#connectWebRtcSignaling(initialPeers);
    }
  }

  async #connectLiveKit() {
    this.onConnectionState?.('connecting');
    const room = new Room({
      adaptiveStream: true,
      dynacast: true
    });
    this.livekitRoom = room;

    room.on(RoomEvent.ConnectionStateChanged, (state) => {
      this.onConnectionState?.(String(state).toLowerCase());
    });

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      const ids = speakers.map((s) => s.identity);
      this.onActiveSpeakers?.(ids);
    });

    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      const peerId = participant.identity;
      if (publication.source === Track.Source.ScreenShare) {
        const stream = new MediaStream([track.mediaStreamTrack]);
        this.onScreenShareTrack?.({
          peerId,
          displayName: participant.name || 'Participant',
          stream,
          active: true
        });
        return;
      }

      let stream = this.remoteStreams.get(peerId);
      if (!stream) {
        stream = new MediaStream();
        this.remoteStreams.set(peerId, stream);
      }
      stream.addTrack(track.mediaStreamTrack);
      this.onRemoteStream?.(peerId, {
        displayName: participant.name || 'Participant',
        stream
      });
    });

    room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
      const peerId = participant.identity;
      if (publication.source === Track.Source.ScreenShare) {
        this.onScreenShareTrack?.({ peerId, active: false });
        return;
      }
      const stream = this.remoteStreams.get(peerId);
      if (stream) {
        stream.removeTrack(track.mediaStreamTrack);
        if (stream.getTracks().length === 0) {
          this.remoteStreams.delete(peerId);
          this.onRemoteStreamRemoved?.(peerId);
        }
      }
    });

    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      const peerId = participant.identity;
      this.remoteStreams.delete(peerId);
      this.onRemoteStreamRemoved?.(peerId);
    });

    await room.connect(this.mediaConfig.livekitUrl, this.mediaConfig.token);
    this.onConnectionState?.('connected');

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        await room.localParticipant.publishTrack(track);
      }
    }
  }

  async #connectWebRtcSignaling(initialPeers) {
    this.onConnectionState?.('connected');

    this.#bindSocketSignaling();
    this.#startLocalSpeakerMonitor();

    // Initiate offers to peers already in room (deterministic: new joiner sends offer)
    for (const peer of initialPeers) {
      if (peer.socketId && peer.socketId !== this.socket.id) {
        await this.#createPeerConnection(peer.socketId, peer.userId, peer.displayName, true);
      }
    }
  }

  #bindSocketSignaling() {
    this._onOffer = async ({ fromSocketId, fromUserId, fromName, sdp }) => {
      if (this.destroyed) return;
      const pc = await this.#createPeerConnection(fromSocketId, fromUserId, fromName, false);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.socket.emit('webrtc:answer', {
        toSocketId: fromSocketId,
        sdp: pc.localDescription,
        meetingId: this.meetingId
      });
    };

    this._onAnswer = async ({ fromSocketId, sdp }) => {
      const pc = this.peerConnections.get(fromSocketId);
      if (pc && sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      }
    };

    this._onIce = async ({ fromSocketId, candidate }) => {
      const pc = this.peerConnections.get(fromSocketId);
      if (pc && candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
    };

    this._onPeerLeft = ({ socketId }) => {
      this.#closePeer(socketId);
    };

    this.socket.on('webrtc:offer', this._onOffer);
    this.socket.on('webrtc:answer', this._onAnswer);
    this.socket.on('webrtc:ice-candidate', this._onIce);
    this.socket.on('room:peer-left', this._onPeerLeft);
  }

  async #createPeerConnection(targetSocketId, targetUserId, targetName, isInitiator) {
    if (this.peerConnections.has(targetSocketId)) {
      return this.peerConnections.get(targetSocketId);
    }

    const pc = new RTCPeerConnection({
      iceServers: this.mediaConfig.iceServers || [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    this.peerConnections.set(targetSocketId, pc);

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.socket.emit('webrtc:ice-candidate', {
          toSocketId: targetSocketId,
          candidate: event.candidate,
          meetingId: this.meetingId
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      const isScreenTrack =
        event.track.kind === 'video' &&
        (event.track.label.toLowerCase().includes('screen') ||
          event.track.label.toLowerCase().includes('window') ||
          event.track.label.toLowerCase().includes('display') ||
          stream.id !== this.remoteStreams.get(targetSocketId)?.id);

      if (this.remoteStreams.has(targetSocketId) && isScreenTrack && event.track.kind === 'video') {
        this.onScreenShareTrack?.({
          peerId: targetUserId || targetSocketId,
          displayName: targetName || 'Participant',
          stream,
          active: true
        });
        event.track.onended = () => {
          this.onScreenShareTrack?.({ peerId: targetUserId || targetSocketId, active: false });
        };
        return;
      }

      this.remoteStreams.set(targetSocketId, stream);
      this.onRemoteStream?.(targetSocketId, {
        userId: targetUserId,
        displayName: targetName || 'Participant',
        stream
      });
      this.#attachAudioAnalyser(targetUserId || targetSocketId, stream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.#closePeer(targetSocketId);
      }
    };

    if (isInitiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.socket.emit('webrtc:offer', {
        toSocketId: targetSocketId,
        sdp: pc.localDescription,
        meetingId: this.meetingId
      });
    }

    return pc;
  }

  #closePeer(socketId) {
    const pc = this.peerConnections.get(socketId);
    if (pc) {
      pc.close();
      this.peerConnections.delete(socketId);
    }
    if (this.remoteStreams.has(socketId)) {
      this.remoteStreams.delete(socketId);
      this.onRemoteStreamRemoved?.(socketId);
    }
  }

  #startLocalSpeakerMonitor() {
    if (this.localStream) {
      this.#attachAudioAnalyser(this.localUser.id, this.localStream);
    }
    this.speakerTimer = setInterval(() => {
      const active = [];
      for (const [id, { analyser, data }] of this.analysers.entries()) {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) sum += data[i];
        const avg = sum / data.length;
        if (avg > 18) active.push(id);
      }
      this.onActiveSpeakers?.(active);
    }, 350);
  }

  #attachAudioAnalyser(id, stream) {
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length) return;
    try {
      if (!this.audioContext) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.audioContext = new AudioCtx();
      }
      const source = this.audioContext.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      const analyser = this.audioContext.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      this.analysers.set(id, { analyser, data: new Uint8Array(analyser.frequencyBinCount) });
    } catch {
      // AudioContext may fail if browser blocks autoplay before interaction
    }
  }

  async setMicEnabled(enabled) {
    if (this.livekitRoom) {
      await this.livekitRoom.localParticipant.setMicrophoneEnabled(enabled);
    }
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = enabled;
      }
    }
  }

  async setCameraEnabled(enabled) {
    if (this.livekitRoom) {
      await this.livekitRoom.localParticipant.setCameraEnabled(enabled);
    }
    if (this.localStream) {
      for (const track of this.localStream.getVideoTracks()) {
        track.enabled = enabled;
      }
    }
  }

  async startScreenShare(onEndedCallback) {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen sharing is not supported in this browser.');
    }

    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: 30 } },
      audio: true
    });
    this.screenStream = displayStream;

    const videoTrack = displayStream.getVideoTracks()[0];
    videoTrack.onended = () => {
      this.stopScreenShare();
      onEndedCallback?.();
    };

    if (this.livekitRoom) {
      await this.livekitRoom.localParticipant.publishTrack(videoTrack, {
        source: Track.Source.ScreenShare
      });
    } else {
      for (const [socketId, pc] of this.peerConnections.entries()) {
        pc.addTrack(videoTrack, displayStream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.socket.emit('webrtc:offer', {
          toSocketId: socketId,
          sdp: pc.localDescription,
          meetingId: this.meetingId
        });
      }
    }

    return displayStream;
  }

  async stopScreenShare() {
    if (!this.screenStream) return;
    for (const track of this.screenStream.getTracks()) {
      if (this.livekitRoom) {
        const pub = this.livekitRoom.localParticipant.getTrackPublication(Track.Source.ScreenShare);
        if (pub?.track) {
          await this.livekitRoom.localParticipant.unpublishTrack(pub.track).catch(() => {});
        }
      } else {
        for (const pc of this.peerConnections.values()) {
          const sender = pc.getSenders().find((s) => s.track === track);
          if (sender) pc.removeTrack(sender);
        }
      }
      track.stop();
    }
    this.screenStream = null;
  }

  async destroy() {
    this.destroyed = true;
    if (this.speakerTimer) clearInterval(this.speakerTimer);
    if (this.audioContext) {
      await this.audioContext.close().catch(() => {});
    }
    await this.stopScreenShare();

    if (this.livekitRoom) {
      await this.livekitRoom.disconnect();
      this.livekitRoom = null;
    }

    if (this.socket) {
      if (this._onOffer) this.socket.off('webrtc:offer', this._onOffer);
      if (this._onAnswer) this.socket.off('webrtc:answer', this._onAnswer);
      if (this._onIce) this.socket.off('webrtc:ice-candidate', this._onIce);
      if (this._onPeerLeft) this.socket.off('room:peer-left', this._onPeerLeft);
    }

    for (const pc of this.peerConnections.values()) {
      pc.close();
    }
    this.peerConnections.clear();
    this.remoteStreams.clear();
  }
}
