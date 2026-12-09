import { verifySupabaseToken } from '../middleware/auth.js';
import { getSupabaseAdmin } from '../config/supabase.js';

export function registerSocketHandlers(io) {
  // In-memory room peer registry per active meeting room
  const roomPeers = new Map();

  function getRoomMap(meetingId) {
    if (!roomPeers.has(meetingId)) {
      roomPeers.set(meetingId, new Map());
    }
    return roomPeers.get(meetingId);
  }

  function listPeers(meetingId) {
    const map = roomPeers.get(meetingId);
    return map ? Array.from(map.values()) : [];
  }

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('UNAUTHORIZED: Missing auth token'));
      }

      const authCtx = await verifySupabaseToken(token);
      socket.user = authCtx.user;
      socket.profile = authCtx.profile;
      return next();
    } catch (err) {
      return next(new Error(`UNAUTHORIZED: ${err.message}`));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.user.id;
    const displayName = socket.profile?.display_name || socket.user.email || 'Participant';

    socket.join(`user:${userId}`);

    socket.on('waiting-room:subscribe', ({ meetingId }) => {
      if (!meetingId) return;
      socket.join(`waiting:${meetingId}`);
    });

    socket.on('room:join', async ({ meetingId, mediaState = {} }, ack) => {
      try {
        if (!meetingId) {
          return ack?.({ ok: false, error: 'meetingId is required' });
        }

        const supabase = getSupabaseAdmin();
        if (!supabase) {
          return ack?.({ ok: false, error: 'Supabase not configured' });
        }

        const { data: meeting } = await supabase
          .from('meetings')
          .select('id, host_id, status')
          .eq('id', meetingId)
          .maybeSingle();

        if (!meeting) {
          return ack?.({ ok: false, error: 'Meeting not found' });
        }
        if (meeting.status === 'ended') {
          return ack?.({ ok: false, error: 'Meeting has ended' });
        }

        const { data: participant } = await supabase
          .from('meeting_participants')
          .select('*')
          .eq('meeting_id', meetingId)
          .eq('user_id', userId)
          .maybeSingle();

        const isHost = meeting.host_id === userId;
        if (!isHost && (!participant || participant.status !== 'admitted')) {
          return ack?.({ ok: false, error: 'Not admitted to meeting room' });
        }

        socket.join(`meeting:${meetingId}`);
        if (isHost) {
          socket.join(`meeting:${meetingId}:hosts`);
        }

        socket.data.meetingId = meetingId;
        const peers = getRoomMap(meetingId);
        const peerInfo = {
          socketId: socket.id,
          userId,
          displayName,
          role: isHost ? 'host' : participant?.role || 'participant',
          micOn: mediaState.micOn !== false,
          camOn: mediaState.camOn !== false,
          screenSharing: Boolean(mediaState.screenSharing)
        };
        peers.set(socket.id, peerInfo);

        socket.to(`meeting:${meetingId}`).emit('room:peer-joined', peerInfo);
        io.to(`meeting:${meetingId}`).emit('room:peers-sync', { peers: listPeers(meetingId) });

        return ack?.({
          ok: true,
          selfSocketId: socket.id,
          peers: listPeers(meetingId)
        });
      } catch (err) {
        return ack?.({ ok: false, error: err.message });
      }
    });

    socket.on('room:media-state', ({ meetingId, micOn, camOn, screenSharing }) => {
      const targetMeeting = meetingId || socket.data.meetingId;
      if (!targetMeeting) return;
      const peers = roomPeers.get(targetMeeting);
      const existing = peers?.get(socket.id);
      if (existing) {
        existing.micOn = micOn !== undefined ? Boolean(micOn) : existing.micOn;
        existing.camOn = camOn !== undefined ? Boolean(camOn) : existing.camOn;
        existing.screenSharing =
          screenSharing !== undefined ? Boolean(screenSharing) : existing.screenSharing;
        peers.set(socket.id, existing);
        io.to(`meeting:${targetMeeting}`).emit('room:peers-sync', {
          peers: listPeers(targetMeeting)
        });
      }
    });

    // WebRTC signaling events for small-room fallback mode
    socket.on('webrtc:offer', ({ toSocketId, sdp, meetingId }) => {
      if (!toSocketId || !sdp) return;
      io.to(toSocketId).emit('webrtc:offer', {
        fromSocketId: socket.id,
        fromUserId: userId,
        fromName: displayName,
        meetingId: meetingId || socket.data.meetingId,
        sdp
      });
    });

    socket.on('webrtc:answer', ({ toSocketId, sdp, meetingId }) => {
      if (!toSocketId || !sdp) return;
      io.to(toSocketId).emit('webrtc:answer', {
        fromSocketId: socket.id,
        fromUserId: userId,
        meetingId: meetingId || socket.data.meetingId,
        sdp
      });
    });

    socket.on('webrtc:ice-candidate', ({ toSocketId, candidate, meetingId }) => {
      if (!toSocketId || !candidate) return;
      io.to(toSocketId).emit('webrtc:ice-candidate', {
        fromSocketId: socket.id,
        fromUserId: userId,
        meetingId: meetingId || socket.data.meetingId,
        candidate
      });
    });

    // Collaborative Whiteboard real-time events (authorized to joined room only)
    socket.on('whiteboard:stroke', ({ meetingId, stroke }) => {
      const targetMeeting = meetingId || socket.data.meetingId;
      if (!targetMeeting || !socket.rooms.has(`meeting:${targetMeeting}`) || !stroke) return;
      socket.to(`meeting:${targetMeeting}`).emit('whiteboard:stroke', {
        stroke,
        by: userId,
        byName: displayName
      });
    });

    socket.on('whiteboard:clear', ({ meetingId }) => {
      const targetMeeting = meetingId || socket.data.meetingId;
      if (!targetMeeting || !socket.rooms.has(`meeting:${targetMeeting}`)) return;
      socket.to(`meeting:${targetMeeting}`).emit('whiteboard:clear', {
        by: userId,
        byName: displayName
      });
    });

    socket.on('whiteboard:request-sync', ({ meetingId }) => {
      const targetMeeting = meetingId || socket.data.meetingId;
      if (!targetMeeting || !socket.rooms.has(`meeting:${targetMeeting}`)) return;
      socket.to(`meeting:${targetMeeting}`).emit('whiteboard:request-sync', {
        requesterSocketId: socket.id
      });
    });

    socket.on('whiteboard:sync-state', ({ toSocketId, strokes }) => {
      const targetMeeting = socket.data.meetingId;
      if (!targetMeeting || !socket.rooms.has(`meeting:${targetMeeting}`)) return;
      if (!toSocketId || !Array.isArray(strokes)) return;
      io.to(toSocketId).emit('whiteboard:sync-state', { strokes });
    });

    socket.on('whiteboard:replace', ({ meetingId, strokes }) => {
      const targetMeeting = meetingId || socket.data.meetingId;
      if (!targetMeeting || !socket.rooms.has(`meeting:${targetMeeting}`) || !Array.isArray(strokes)) return;
      socket.to(`meeting:${targetMeeting}`).emit('whiteboard:replace', {
        strokes,
        by: userId,
        byName: displayName
      });
    });

    socket.on('room:leave', ({ meetingId }) => {
      const targetMeeting = meetingId || socket.data.meetingId;
      if (!targetMeeting) return;
      socket.leave(`meeting:${targetMeeting}`);
      socket.leave(`meeting:${targetMeeting}:hosts`);
      const peers = roomPeers.get(targetMeeting);
      if (peers?.has(socket.id)) {
        peers.delete(socket.id);
        socket.to(`meeting:${targetMeeting}`).emit('room:peer-left', {
          socketId: socket.id,
          userId
        });
        io.to(`meeting:${targetMeeting}`).emit('room:peers-sync', {
          peers: listPeers(targetMeeting)
        });
      }
      socket.data.meetingId = null;
    });

    socket.on('disconnect', () => {
      const targetMeeting = socket.data.meetingId;
      if (!targetMeeting) return;
      const peers = roomPeers.get(targetMeeting);
      if (peers?.has(socket.id)) {
        peers.delete(socket.id);
        socket.to(`meeting:${targetMeeting}`).emit('room:peer-left', {
          socketId: socket.id,
          userId
        });
        io.to(`meeting:${targetMeeting}`).emit('room:peers-sync', {
          peers: listPeers(targetMeeting)
        });
        if (peers.size === 0) {
          roomPeers.delete(targetMeeting);
        }
      }
    });
  });
}
