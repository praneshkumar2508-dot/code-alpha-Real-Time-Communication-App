import { icon } from '../components/Icons.js';
import { mountLiveSubtitles } from '../components/LiveSubtitles.js';
import { openModal } from '../components/Modal.js';
import { mountRoomChat, mountRoomFiles } from '../components/RoomChatAndFiles.js';
import { mountRoomIntelligence } from '../components/RoomIntelligence.js';
import { mountWhiteboard } from '../components/Whiteboard.js';
import { apiRequest } from '../core/api.js';
import { VyraMediaTransport } from '../core/mediaTransport.js';
import { escapeHtml, getInitials } from '../core/sanitize.js';
import { connectSocket } from '../core/socket.js';
import { getState } from '../core/store.js';
import { showToast } from '../core/toast.js';

export function renderMeetingRoomPage({ params, navigate }) {
  const meetingId = params.id;

  return {
    title: 'Meeting Room — VYRA',
    shell: 'raw',
    html: `
      <div class="room-layout" id="room-root">
        <header class="room-topbar">
          <div style="display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap;">
            <a href="/dashboard" class="brand-mark" data-link aria-label="Back to Dashboard">
              <span class="brand-emblem">${icon('vyra', 16)}</span>
              <span>VYRA</span>
            </a>
            <div>
              <h1 id="room-title" style="font-size: 1.05rem;">Connecting to room...</h1>
              <div style="display: flex; align-items: center; gap: 0.5rem; margin-top: 0.15rem;">
                <span class="badge mono" id="room-code-badge">---</span>
                <button type="button" class="btn btn-ghost btn-sm" id="copy-room-link" style="min-block-size: 28px; padding: 0.15rem 0.5rem;">
                  ${icon('copy', 13)} Copy link
                </button>
              </div>
            </div>
          </div>

          <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
            <span class="badge" id="room-conn-badge">Connecting...</span>
            <span class="badge badge-accent" id="room-media-badge">WebRTC</span>
            <span class="badge mono" id="room-timer">00:00</span>
          </div>
        </header>

        <div class="room-body" id="room-body">
          <main id="main-content" class="room-stage" tabindex="-1">
            <section id="screen-stage" class="screen-stage" hidden aria-label="Shared screen view">
              <video id="screen-stage-video" autoplay playsinline></video>
              <div class="tile-overlay">
                <span class="tile-label" id="screen-stage-label">Screen share</span>
              </div>
            </section>

            <section id="whiteboard-container" class="whiteboard-stage" hidden aria-label="Collaborative Whiteboard"></section>

            <section id="subtitles-bar-container" hidden aria-label="Live Subtitles & Language Bridge"></section>

            <div id="subtitle-stage-overlay" class="subtitle-overlay" hidden aria-live="polite"></div>

            <section class="video-grid" id="video-grid" aria-label="Participant video feeds">
              <div class="card" id="room-loading-card">
                <p class="text-secondary">Initializing media devices and signaling...</p>
              </div>
            </section>
          </main>

          <aside class="room-drawer" id="room-drawer" aria-label="Collaboration sidebar">
            <div class="drawer-tabs" role="tablist" aria-label="Room tools">
              <button type="button" role="tab" class="drawer-tab" data-tab="people" aria-selected="true">People</button>
              <button type="button" role="tab" class="drawer-tab" data-tab="chat" aria-selected="false">Chat</button>
              <button type="button" role="tab" class="drawer-tab" data-tab="files" aria-selected="false">Files</button>
              <button type="button" role="tab" class="drawer-tab" data-tab="intel" aria-selected="false">AI Notes</button>
            </div>
            <div class="drawer-panel" id="drawer-panel-people"></div>
            <div class="drawer-panel" id="drawer-panel-chat" hidden></div>
            <div class="drawer-panel" id="drawer-panel-files" hidden></div>
            <div class="drawer-panel" id="drawer-panel-intel" hidden></div>
          </aside>
        </div>

        <footer class="room-controls" aria-label="Meeting controls">
          <button type="button" class="ctrl-btn" id="btn-mic" aria-pressed="true">${icon('mic', 16)} Mic On</button>
          <button type="button" class="ctrl-btn" id="btn-cam" aria-pressed="true">${icon('video', 16)} Camera On</button>
          <button type="button" class="ctrl-btn" id="btn-screen" aria-pressed="false">${icon('monitor', 16)} Share Screen</button>
          <button type="button" class="ctrl-btn" id="btn-wb" aria-pressed="false">${icon('penTool', 16)} Whiteboard</button>
          <button type="button" class="ctrl-btn" id="btn-subtitles" aria-pressed="false">${icon('globe', 16)} Subtitles</button>
          <button type="button" class="ctrl-btn is-active" id="btn-drawer" aria-pressed="true">${icon('users', 16)} Sidebar</button>
          <button type="button" class="ctrl-btn is-muted" id="btn-leave">${icon('phoneOff', 16)} Leave</button>
          <button type="button" class="btn btn-danger btn-sm" id="btn-end-meeting" hidden>End Meeting</button>
        </footer>
      </div>
    `,
    mount: async () => {
      const { user, profile } = getState();
      let lobbyPrefs = { micOn: true, camOn: true, camId: '', micId: '' };
      try {
        const stored = sessionStorage.getItem('vyra.lobbyPrefs');
        if (stored) lobbyPrefs = { ...lobbyPrefs, ...JSON.parse(stored) };
      } catch {
        // Ignore storage errors
      }

      let micOn = lobbyPrefs.micOn !== false;
      let camOn = lobbyPrefs.camOn !== false;
      let screenSharing = false;
      let whiteboardOpen = false;
      let subtitlesOpen = false;
      let drawerOpen = true;

      let localStream = null;
      let socket = null;
      let transport = null;
      let meetingData = null;
      let wbController = null;
      let subtitlesController = null;
      let timerInterval = null;
      let activeSpeakers = new Set();
      let roomParticipants = [];
      let livePeers = [];
      const remoteTiles = new Map();
      const cleanups = [];

      const connBadge = document.getElementById('room-conn-badge');
      const mediaBadge = document.getElementById('room-media-badge');
      const videoGrid = document.getElementById('video-grid');

      const btnMic = document.getElementById('btn-mic');
      const btnCam = document.getElementById('btn-cam');
      const btnScreen = document.getElementById('btn-screen');
      const btnWb = document.getElementById('btn-wb');
      const btnSubtitles = document.getElementById('btn-subtitles');
      const btnDrawer = document.getElementById('btn-drawer');
      const wbContainer = document.getElementById('whiteboard-container');
      const subtitlesBarContainer = document.getElementById('subtitles-bar-container');
      const subtitleStageOverlay = document.getElementById('subtitle-stage-overlay');

      const ensureWhiteboardMounted = () => {
        if (!wbController && wbContainer) {
          wbController = mountWhiteboard({
            container: wbContainer,
            meetingId,
            socket
          });
          cleanups.push(() => wbController?.destroy());
        }
        return wbController;
      };

      const ensureSubtitlesMounted = () => {
        if (!subtitlesController && subtitlesBarContainer && subtitleStageOverlay) {
          subtitlesController = mountLiveSubtitles({
            container: subtitlesBarContainer,
            overlayEl: subtitleStageOverlay,
            meetingId,
            socket
          });
          cleanups.push(() => subtitlesController?.destroy());
        }
        return subtitlesController;
      };

      const updateConnectionBadge = (stateText) => {
        if (!connBadge) return;
        connBadge.textContent = stateText;
        connBadge.className =
          stateText === 'connected'
            ? 'badge badge-success'
            : stateText === 'reconnecting'
              ? 'badge badge-warning'
              : 'badge badge-accent';
      };

      const renderVideoTile = (key, { displayName, stream, isLocal = false, micMuted = false }) => {
        let tile = document.getElementById(`tile-${key}`);
        if (!tile) {
          tile = document.createElement('article');
          tile.id = `tile-${key}`;
          tile.className = `video-tile ${isLocal ? 'is-local' : ''}`;
          tile.innerHTML = `
            <video autoplay playsinline ${isLocal ? 'muted' : ''}></video>
            <div class="avatar-fallback" hidden style="position: absolute; display: grid; place-items: center; gap: 0.4rem;">
              <div class="avatar-circle" style="width: 56px; height: 56px; font-size: 1.15rem;">${escapeHtml(getInitials(displayName))}</div>
            </div>
            <div class="tile-overlay">
              <span class="tile-label">${escapeHtml(displayName)}${isLocal ? ' (You)' : ''}</span>
              <span class="tile-label tile-mic-state" ${micMuted ? '' : 'hidden'}>Muted</span>
            </div>
          `;
          videoGrid.appendChild(tile);
        }

        const video = tile.querySelector('video');
        const fallback = tile.querySelector('.avatar-fallback');
        if (stream) {
          if (video.srcObject !== stream) video.srcObject = stream;
          const hasLiveVideo = stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live');
          fallback.hidden = hasLiveVideo;
          video.hidden = !hasLiveVideo;
        } else {
          fallback.hidden = false;
          video.hidden = true;
        }

        const micBadge = tile.querySelector('.tile-mic-state');
        if (micBadge) micBadge.hidden = !micMuted;
      };

      const syncControlButtons = () => {
        btnMic.setAttribute('aria-pressed', String(micOn));
        btnMic.className = `ctrl-btn ${micOn ? '' : 'is-muted'}`;
        btnMic.innerHTML = `${icon(micOn ? 'mic' : 'micOff', 16)} ${micOn ? 'Mic On' : 'Muted'}`;

        btnCam.setAttribute('aria-pressed', String(camOn));
        btnCam.className = `ctrl-btn ${camOn ? '' : 'is-muted'}`;
        btnCam.innerHTML = `${icon(camOn ? 'video' : 'videoOff', 16)} ${camOn ? 'Camera On' : 'Cam Off'}`;

        btnScreen.setAttribute('aria-pressed', String(screenSharing));
        btnScreen.className = `ctrl-btn ${screenSharing ? 'is-active' : ''}`;
        btnScreen.innerHTML = `${icon('monitor', 16)} ${screenSharing ? 'Stop Share' : 'Share Screen'}`;

        renderVideoTile('local', {
          displayName: meetingData?.currentParticipant?.display_name || profile?.display_name || 'You',
          stream: localStream,
          isLocal: true,
          micMuted: !micOn
        });
      };

      const renderPeoplePanel = () => {
        const panel = document.getElementById('drawer-panel-people');
        if (!panel || !meetingData) return;

        const isHost = meetingData.isHost;
        const waiting = roomParticipants.filter((p) => p.status === 'waiting');
        const admitted = roomParticipants.filter((p) => p.status === 'admitted');

        panel.innerHTML = `
          ${
            isHost && waiting.length > 0
              ? `<section class="card" style="border-color: var(--status-warning-border); background: var(--status-warning-bg);">
                  <h2 style="font-size: 0.95rem; margin-bottom: 0.65rem;">Waiting Room (${waiting.length})</h2>
                  <ul class="meeting-list">
                    ${waiting
                      .map(
                        (p) => `
                          <li class="meeting-row" style="padding: 0.65rem;">
                            <div>
                              <strong style="font-size: 0.88rem;">${escapeHtml(p.display_name)}</strong>
                            </div>
                            <div style="display: flex; gap: 0.4rem;">
                              <button type="button" class="btn btn-primary btn-sm" data-admit="${escapeHtml(p.user_id)}">Admit</button>
                              <button type="button" class="btn btn-danger btn-sm" data-deny="${escapeHtml(p.user_id)}">Deny</button>
                            </div>
                          </li>
                        `
                      )
                      .join('')}
                  </ul>
                </section>`
              : ''
          }

          <div style="display: flex; align-items: center; justify-content: space-between;">
            <h2 style="font-size: 0.98rem;">Participants (${admitted.length})</h2>
            ${isHost ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-invite-more">Invite</button>` : ''}
          </div>

          <ul class="meeting-list">
            ${admitted
              .map((p) => {
                const live = livePeers.find((lp) => lp.userId === p.user_id);
                return `
                  <li class="meeting-row" style="padding: 0.65rem 0.8rem;">
                    <div style="min-width: 0;">
                      <div style="display: flex; align-items: center; gap: 0.4rem;">
                        <strong style="font-size: 0.9rem;">${escapeHtml(p.display_name)}</strong>
                        ${p.role === 'host' ? '<span class="badge badge-accent">Host</span>' : ''}
                      </div>
                      <div class="text-muted" style="font-size: 0.78rem;">
                        ${live ? (live.micOn ? 'Mic on' : 'Muted') : 'Offline / Reconnecting'}
                      </div>
                    </div>
                    ${
                      isHost && p.user_id !== user.id
                        ? `<div style="display: flex; gap: 0.35rem;">
                            <button type="button" class="btn btn-ghost btn-sm" data-host-mute="${escapeHtml(p.user_id)}" title="Mute participant">Mute</button>
                            <button type="button" class="btn btn-danger btn-sm" data-host-remove="${escapeHtml(p.user_id)}" title="Remove participant">Remove</button>
                          </div>`
                        : ''
                    }
                  </li>
                `;
              })
              .join('')}
          </ul>
        `;

        panel.querySelectorAll('[data-admit]').forEach((btn) => {
          btn.addEventListener('click', () => handleDecision(btn.dataset.admit, 'admit'));
        });
        panel.querySelectorAll('[data-deny]').forEach((btn) => {
          btn.addEventListener('click', () => handleDecision(btn.dataset.deny, 'deny'));
        });
        panel.querySelectorAll('[data-host-mute]').forEach((btn) => {
          btn.addEventListener('click', () => handleHostAction('mute', btn.dataset.hostMute));
        });
        panel.querySelectorAll('[data-host-remove]').forEach((btn) => {
          btn.addEventListener('click', () => handleHostAction('remove', btn.dataset.hostRemove));
        });

        document.getElementById('btn-invite-more')?.addEventListener('click', () => {
          openModal({
            title: 'Invite Participants',
            contentHtml: `
              <form id="modal-invite-form" class="form-stack">
                <div class="field">
                  <label for="modal-invite-emails">Email addresses</label>
                  <textarea id="modal-invite-emails" placeholder="colleague@company.com" required></textarea>
                </div>
                <button type="submit" class="btn btn-primary">Send Invitations</button>
              </form>
            `,
            onMount: (body, close) => {
              body.querySelector('#modal-invite-form').addEventListener('submit', async (ev) => {
                ev.preventDefault();
                const emails = body
                  .querySelector('#modal-invite-emails')
                  .value.split(/[\s,;]+/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                try {
                  await apiRequest(`/api/meetings/${meetingId}/invitations`, {
                    method: 'POST',
                    body: { emails }
                  });
                  showToast(`Added ${emails.length} invitation(s).`, 'success');
                  close();
                } catch (err) {
                  showToast(err.message, 'error');
                }
              });
            }
          });
        });
      };

      const refreshMeetingDetails = async () => {
        meetingData = await apiRequest(`/api/meetings/${meetingId}`);
        roomParticipants = meetingData.participants || [];
        document.getElementById('room-title').textContent = meetingData.meeting.title;
        document.getElementById('room-code-badge').textContent = meetingData.meeting.meeting_code;
        document.getElementById('btn-end-meeting').hidden = !meetingData.isHost;
        renderPeoplePanel();
      };

      const handleDecision = async (targetUserId, decision) => {
        try {
          await apiRequest(`/api/meetings/${meetingId}/participants/${targetUserId}/decision`, {
            method: 'POST',
            body: { decision }
          });
          showToast(decision === 'admit' ? 'Participant admitted.' : 'Participant denied.', 'success');
          await refreshMeetingDetails();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };

      const handleHostAction = async (action, targetUserId) => {
        try {
          await apiRequest(`/api/meetings/${meetingId}/host-action`, {
            method: 'POST',
            body: { action, target_user_id: targetUserId }
          });
          showToast(action === 'mute' ? 'Mute signal sent.' : 'Participant removed.', 'info');
          await refreshMeetingDetails();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };

      // Bind Whiteboard button immediately so it always responds cleanly
      btnWb.addEventListener('click', () => {
        ensureWhiteboardMounted();
        whiteboardOpen = !whiteboardOpen;
        wbContainer.hidden = !whiteboardOpen;
        btnWb.setAttribute('aria-pressed', String(whiteboardOpen));
        btnWb.className = `ctrl-btn ${whiteboardOpen ? 'is-active' : ''}`;
        if (whiteboardOpen) {
          wbController?.onOpen?.();
          wbContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });

      btnSubtitles?.addEventListener('click', () => {
        const ctrl = ensureSubtitlesMounted();
        subtitlesOpen = !subtitlesOpen;
        subtitlesBarContainer.hidden = !subtitlesOpen;
        btnSubtitles.setAttribute('aria-pressed', String(subtitlesOpen));
        btnSubtitles.className = `ctrl-btn ${subtitlesOpen ? 'is-active' : ''}`;
        ctrl?.setEnabled?.(subtitlesOpen);
        if (subtitlesOpen) {
          subtitlesBarContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });

      try {
        await refreshMeetingDetails();
        if (meetingData.meeting.status === 'ended') {
          showToast('This meeting has already ended.', 'info');
          navigate(`/reports/${meetingId}`, { replace: true });
          return;
        }

        // Mount whiteboard and subtitles as soon as room authorization succeeds
        ensureWhiteboardMounted();
        ensureSubtitlesMounted();

        // Acquire local media gracefully (fallback to audio-only or listen-only if denied)
        if (navigator.mediaDevices?.getUserMedia) {
          try {
            localStream = await navigator.mediaDevices.getUserMedia({
              video: lobbyPrefs.camId ? { deviceId: { exact: lobbyPrefs.camId } } : true,
              audio: lobbyPrefs.micId ? { deviceId: { exact: lobbyPrefs.micId } } : true
            });
            for (const t of localStream.getAudioTracks()) t.enabled = micOn;
            for (const t of localStream.getVideoTracks()) t.enabled = camOn;
          } catch {
            showToast('Camera/microphone access was denied or unavailable. Joined in listen-only mode.', 'warning');
            micOn = false;
            camOn = false;
          }
        }

        document.getElementById('room-loading-card')?.remove();
        renderVideoTile('local', {
          displayName: meetingData.currentParticipant?.display_name || profile?.display_name || 'You',
          stream: localStream,
          isLocal: true,
          micMuted: !micOn
        });

        const { media } = await apiRequest(`/api/meetings/${meetingId}/media-token`, { method: 'POST' });
        mediaBadge.textContent = media.mode === 'livekit-sfu' ? 'LiveKit SFU' : 'WebRTC Direct';

        socket = await connectSocket();
        const joinAck = await new Promise((resolve) => {
          socket.emit(
            'room:join',
            { meetingId, mediaState: { micOn, camOn, screenSharing } },
            (resp) => resolve(resp)
          );
        });

        if (!joinAck?.ok) {
          throw new Error(joinAck?.error || 'Could not enter signaling room.');
        }

        livePeers = joinAck.peers || [];
        renderPeoplePanel();

        transport = new VyraMediaTransport({
          mediaConfig: media,
          socket,
          meetingId,
          localUser: user,
          localStream,
          onConnectionState: (state) => updateConnectionBadge(state),
          onRemoteStream: (peerKey, { displayName, stream }) => {
            remoteTiles.set(peerKey, { displayName, stream });
            renderVideoTile(peerKey, { displayName, stream });
          },
          onRemoteStreamRemoved: (peerKey) => {
            remoteTiles.delete(peerKey);
            document.getElementById(`tile-${peerKey}`)?.remove();
          },
          onScreenShareTrack: ({ displayName, stream, active }) => {
            const stage = document.getElementById('screen-stage');
            const stageVideo = document.getElementById('screen-stage-video');
            const stageLabel = document.getElementById('screen-stage-label');
            if (active && stream) {
              stageVideo.srcObject = stream;
              stageLabel.textContent = `${displayName} is sharing their screen`;
              stage.hidden = false;
            } else {
              stageVideo.srcObject = null;
              stage.hidden = true;
            }
          },
          onActiveSpeakers: (speakerIds) => {
            activeSpeakers = new Set(speakerIds);
            const localTile = document.getElementById('tile-local');
            localTile?.classList.toggle('is-speaking', activeSpeakers.has(user.id));
            for (const [key] of remoteTiles.entries()) {
              const peer = livePeers.find((p) => p.socketId === key || p.userId === key);
              const tile = document.getElementById(`tile-${key}`);
              const speaking = activeSpeakers.has(key) || (peer && activeSpeakers.has(peer.userId));
              tile?.classList.toggle('is-speaking', Boolean(speaking));
            }
          }
        });

        await transport.connect(livePeers);

        // Socket listeners
        socket.on('room:peers-sync', ({ peers }) => {
          livePeers = peers || [];
          renderPeoplePanel();
        });
        socket.on('waiting-room:updated', () => {
          showToast('A participant is waiting for host admission.', 'info');
          refreshMeetingDetails();
        });
        socket.on('meeting:participants-changed', () => refreshMeetingDetails());
        socket.on('meeting:force-mute', async () => {
          micOn = false;
          await transport?.setMicEnabled(false);
          syncControlButtons();
          showToast('You were muted by the meeting host.', 'warning');
        });
        socket.on('meeting:removed', () => {
          showToast('You were removed from this meeting by the host.', 'error');
          navigate('/dashboard', { replace: true });
        });
        socket.on('meeting:ended', () => {
          showToast('The host ended the meeting. Opening Meeting Intelligence Report...', 'info');
          navigate(`/reports/${meetingId}`, { replace: true });
        });
        socket.on('disconnect', () => updateConnectionBadge('reconnecting'));
        socket.on('connect', () => updateConnectionBadge('connected'));

        // Attach live Socket.io channel to Whiteboard & Subtitles & mount sidebar tools
        ensureWhiteboardMounted()?.attachSocket(socket);
        ensureSubtitlesMounted()?.attachSocket(socket);
        cleanups.push(
          mountRoomChat({
            panel: document.getElementById('drawer-panel-chat'),
            meetingId,
            socket
          })
        );
        cleanups.push(
          mountRoomFiles({
            panel: document.getElementById('drawer-panel-files'),
            meetingId,
            socket
          })
        );
        cleanups.push(
          mountRoomIntelligence({
            panel: document.getElementById('drawer-panel-intel'),
            meetingId,
            socket,
            isHost: meetingData.isHost,
            initialMeeting: meetingData.meeting,
            initialParticipant: meetingData.currentParticipant
          })
        );

        // Live elapsed timer
        const startTime = new Date(meetingData.meeting.started_at || Date.now()).getTime();
        const timerEl = document.getElementById('room-timer');
        timerInterval = setInterval(() => {
          const secs = Math.max(0, Math.floor((Date.now() - startTime) / 1000));
          const mins = String(Math.floor(secs / 60)).padStart(2, '0');
          const rem = String(secs % 60).padStart(2, '0');
          if (timerEl) timerEl.textContent = `${mins}:${rem}`;
        }, 1000);
      } catch (err) {
        updateConnectionBadge('error');
        videoGrid.innerHTML = `
          <div class="alert-banner is-error" role="alert">
            <span>Unable to connect to meeting room: ${escapeHtml(err.message)}</span>
          </div>
        `;
      }

      syncControlButtons();

      btnMic.addEventListener('click', async () => {
        micOn = !micOn;
        await transport?.setMicEnabled(micOn);
        socket?.emit('room:media-state', { meetingId, micOn, camOn, screenSharing });
        syncControlButtons();
      });

      btnCam.addEventListener('click', async () => {
        camOn = !camOn;
        await transport?.setCameraEnabled(camOn);
        socket?.emit('room:media-state', { meetingId, micOn, camOn, screenSharing });
        syncControlButtons();
      });

      btnScreen.addEventListener('click', async () => {
        if (!transport) return;
        if (!screenSharing) {
          try {
            const displayStream = await transport.startScreenShare(() => {
              screenSharing = false;
              document.getElementById('screen-stage').hidden = true;
              document.getElementById('screen-stage-video').srcObject = null;
              socket?.emit('room:media-state', { meetingId, micOn, camOn, screenSharing: false });
              syncControlButtons();
            });
            screenSharing = true;
            const stage = document.getElementById('screen-stage');
            const stageVideo = document.getElementById('screen-stage-video');
            stageVideo.srcObject = displayStream;
            document.getElementById('screen-stage-label').textContent = 'You are sharing your screen';
            stage.hidden = false;
            socket?.emit('room:media-state', { meetingId, micOn, camOn, screenSharing: true });
            syncControlButtons();
          } catch (err) {
            showToast(err.name === 'NotAllowedError' ? 'Screen share permission was cancelled.' : err.message, 'warning');
          }
        } else {
          await transport.stopScreenShare();
          screenSharing = false;
          document.getElementById('screen-stage').hidden = true;
          document.getElementById('screen-stage-video').srcObject = null;
          socket?.emit('room:media-state', { meetingId, micOn, camOn, screenSharing: false });
          syncControlButtons();
        }
      });

      btnDrawer.addEventListener('click', () => {
        drawerOpen = !drawerOpen;
        document.getElementById('room-drawer').hidden = !drawerOpen;
        document.getElementById('room-body').classList.toggle('is-drawer-closed', !drawerOpen);
        btnDrawer.setAttribute('aria-pressed', String(drawerOpen));
        btnDrawer.className = `ctrl-btn ${drawerOpen ? 'is-active' : ''}`;
      });

      // Drawer tabs
      const tabs = document.querySelectorAll('.drawer-tab');
      tabs.forEach((tab) => {
        tab.addEventListener('click', () => {
          const target = tab.dataset.tab;
          tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
          document.querySelectorAll('.drawer-panel').forEach((p) => {
            p.hidden = p.id !== `drawer-panel-${target}`;
          });
        });
      });

      document.getElementById('copy-room-link').addEventListener('click', async () => {
        const code = meetingData?.meeting?.meeting_code || meetingId;
        const url = `${window.location.origin}/meetings?code=${encodeURIComponent(code)}`;
        await navigator.clipboard.writeText(url).catch(() => {});
        showToast('Invite link copied.', 'success');
      });

      document.getElementById('btn-leave').addEventListener('click', async () => {
        await apiRequest(`/api/meetings/${meetingId}/leave`, { method: 'POST' }).catch(() => {});
        navigate('/dashboard');
      });

      document.getElementById('btn-end-meeting').addEventListener('click', () => {
        openModal({
          title: 'End meeting for all participants?',
          contentHtml: `
            <p class="text-secondary">Ending this meeting closes the room for everyone and saves the final duration and workspace history.</p>
            <div style="display: flex; justify-content: flex-end; gap: 0.65rem; margin-top: 1.25rem;">
              <button type="button" class="btn btn-secondary" id="cancel-end-btn">Cancel</button>
              <button type="button" class="btn btn-danger" id="confirm-end-btn">End Meeting</button>
            </div>
          `,
          onMount: (body, close) => {
            body.querySelector('#cancel-end-btn').addEventListener('click', close);
            body.querySelector('#confirm-end-btn').addEventListener('click', async () => {
              await apiRequest(`/api/meetings/${meetingId}/end`, { method: 'POST' });
              close();
              navigate(`/reports/${meetingId}`);
            });
          }
        });
      });

      return async () => {
        if (timerInterval) clearInterval(timerInterval);
        for (const fn of cleanups) {
          try {
            await fn();
          } catch {
            // Ignore
          }
        }
        if (socket) {
          socket.emit('room:leave', { meetingId });
        }
        if (transport) {
          await transport.destroy();
        }
        if (localStream) {
          for (const t of localStream.getTracks()) t.stop();
        }
      };
    }
  };
}
