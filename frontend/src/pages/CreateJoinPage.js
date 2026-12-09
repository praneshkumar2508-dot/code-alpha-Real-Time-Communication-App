import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime } from '../core/sanitize.js';
import { getState } from '../core/store.js';
import { connectSocket } from '../core/socket.js';
import { showToast } from '../core/toast.js';

export function renderCreateJoinPage({ query, navigate }) {
  const initialTab = query.get('code') ? 'join' : query.get('tab') || 'create';
  const presetCode = query.get('code') || '';
  const { profile } = getState();

  return {
    title: 'Create or Join Meeting — VYRA',
    shell: 'app',
    html: `
      <header class="page-header">
        <div>
          <h1 class="page-title">Meetings Lobby</h1>
          <p class="text-secondary" style="margin-top: 0.25rem;">
            Launch an instant room, schedule a session, or verify your camera &amp; microphone before joining.
          </p>
        </div>
      </header>

      <div class="lobby-grid">
        <section class="card">
          <div class="auth-tabs" role="tablist" aria-label="Meeting workflow" style="margin-top: 0;">
            <button type="button" role="tab" class="auth-tab" id="tab-create" aria-selected="${initialTab !== 'join'}">Create / Schedule</button>
            <button type="button" role="tab" class="auth-tab" id="tab-join" aria-selected="${initialTab === 'join'}">Join Meeting</button>
          </div>

          <div id="lobby-feedback" aria-live="polite" style="margin-bottom: 1rem;"></div>

          <!-- Create / Schedule Form -->
          <form id="create-meeting-form" class="form-stack" ${initialTab === 'join' ? 'hidden' : ''}>
            <div class="field">
              <label for="m-title">Meeting title</label>
              <input type="text" id="m-title" name="title" placeholder="Sprint 14 Architecture Sync" minlength="2" maxlength="140" required>
            </div>

            <div class="field">
              <label for="m-mode">Session timing</label>
              <select id="m-mode" name="mode">
                <option value="instant" ${initialTab === 'schedule' ? '' : 'selected'}>Start instant meeting now</option>
                <option value="scheduled" ${initialTab === 'schedule' ? 'selected' : ''}>Schedule for a future date &amp; time</option>
              </select>
            </div>

            <div class="field" id="schedule-dt-wrap" ${initialTab === 'schedule' ? '' : 'hidden'}>
              <label for="m-scheduled-for">Scheduled date &amp; time</label>
              <input type="datetime-local" id="m-scheduled-for" name="scheduled_for">
            </div>

            <div class="field">
              <label for="m-access">Access policy</label>
              <select id="m-access" name="access_type">
                <option value="approval_required" selected>Host approval required (waiting room)</option>
                <option value="invite_only">Private (invited emails only)</option>
                <option value="link">Anyone signed in with meeting link or code</option>
              </select>
            </div>

            <div class="field">
              <label for="m-invites">Invite participants (optional)</label>
              <span id="m-invites-hint" class="field-hint">Separate email addresses with commas or new lines.</span>
              <textarea id="m-invites" name="invited_emails" aria-describedby="m-invites-hint" placeholder="alex@company.com, sam@company.com"></textarea>
            </div>

            <div class="field">
              <label for="m-description">Description</label>
              <input type="text" id="m-description" name="description" maxlength="1500" placeholder="Short context for participants">
            </div>

            <div class="field">
              <label for="m-agenda">Agenda</label>
              <textarea id="m-agenda" name="agenda" maxlength="3000" placeholder="1. Review goals&#10;2. Confirm architecture&#10;3. Assign action items"></textarea>
            </div>

            <div class="checkbox-row">
              <input type="checkbox" id="m-transcription" name="transcription_enabled" ${profile?.transcription_consent_default ? 'checked' : ''}>
              <label for="m-transcription">Enable VYRA Meeting Intelligence transcription (participants are asked for consent)</label>
            </div>

            <button type="submit" class="btn btn-primary" id="create-meeting-btn">${icon('plus', 16)} Create Meeting</button>
          </form>

          <!-- Created Result Box -->
          <div id="created-meeting-card" class="card-elevated" hidden style="margin-top: 1rem;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;">
              <h2 style="font-size: 1.15rem;" id="created-title">Meeting Created</h2>
              <span class="badge badge-accent mono" id="created-code"></span>
            </div>
            <p class="text-secondary" id="created-meta" style="margin-top: 0.45rem; font-size: 0.9rem;"></p>
            <div style="display: flex; flex-wrap: wrap; gap: 0.65rem; margin-top: 1rem;">
              <button type="button" class="btn btn-secondary btn-sm" id="copy-share-link">${icon('copy', 15)} Copy Invite Link</button>
              <button type="button" class="btn btn-primary btn-sm" id="enter-created-room">${icon('video', 15)} Enter Meeting Room</button>
            </div>
          </div>

          <!-- Join Form -->
          <div id="join-meeting-panel" class="form-stack" ${initialTab === 'join' ? '' : 'hidden'}>
            <form id="lookup-meeting-form" class="form-stack">
              <div class="field">
                <label for="join-code">Meeting ID, code, or invite link</label>
                <span id="join-code-hint" class="field-hint">Enter a code like ABC-DEF-GHI or paste a full VYRA meeting URL.</span>
                <input
                  type="text"
                  id="join-code"
                  name="identifier"
                  aria-describedby="join-code-hint"
                  spellcheck="false"
                  value="${escapeHtml(presetCode)}"
                  placeholder="ABC-DEF-GHI"
                  required
                >
              </div>
              <button type="submit" class="btn btn-secondary" id="lookup-btn">${icon('search', 16)} Validate Meeting Access</button>
            </form>

            <div id="join-preview-card" class="card-elevated" hidden>
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
                <h2 id="jp-title" style="font-size: 1.15rem;"></h2>
                <span class="badge badge-accent mono" id="jp-code"></span>
              </div>
              <p id="jp-host" class="text-muted" style="font-size: 0.85rem; margin-top: 0.3rem;"></p>
              <p id="jp-desc" class="text-secondary" style="font-size: 0.9rem; margin-top: 0.5rem;"></p>
              <div id="jp-access-banner" style="margin-top: 0.85rem;"></div>

              <div class="field" style="margin-top: 0.9rem;">
                <label for="jp-display-name">Display name in meeting</label>
                <input type="text" id="jp-display-name" value="${escapeHtml(profile?.display_name || '')}" maxlength="80" required>
              </div>

              <div class="checkbox-row" style="margin-top: 0.75rem;">
                <input type="checkbox" id="jp-consent" ${profile?.transcription_consent_default ? 'checked' : ''}>
                <label for="jp-consent">I consent to live transcription &amp; AI meeting notes if enabled by the host</label>
              </div>

              <div style="margin-top: 1rem; display: flex; flex-wrap: wrap; gap: 0.65rem;">
                <button type="button" class="btn btn-primary" id="join-now-btn">${icon('video', 16)} Join Meeting</button>
              </div>
            </div>
          </div>
        </section>

        <!-- Device Check & Preview Lobby -->
        <section class="card" aria-labelledby="device-check-heading">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 0.85rem;">
            <h2 id="device-check-heading" style="font-size: 1.15rem;">Audio &amp; Video Check</h2>
            <span class="badge" id="perm-status-badge">Checking permissions...</span>
          </div>

          <div class="device-preview-box">
            <video id="lobby-video-preview" autoplay muted playsinline></video>
            <div id="lobby-video-off" hidden style="position: absolute; text-align: center; padding: 1rem; color: #cbd5e1;">
              ${icon('videoOff', 28)}
              <div style="margin-top: 0.35rem; font-size: 0.9rem;">Camera preview is off</div>
            </div>
          </div>

          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem; margin-top: 0.9rem;">
            <button type="button" class="btn btn-secondary btn-sm" id="toggle-preview-mic" aria-pressed="true">
              ${icon('mic', 15)} Mic On
            </button>
            <button type="button" class="btn btn-secondary btn-sm" id="toggle-preview-cam" aria-pressed="true">
              ${icon('video', 15)} Camera On
            </button>
            <button type="button" class="btn btn-ghost btn-sm" id="recheck-devices-btn">Recheck Devices</button>
          </div>

          <div class="field" style="margin-top: 1rem;">
            <label for="mic-level-label">Microphone input level</label>
            <div class="audio-meter" role="progressbar" aria-labelledby="mic-level-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="mic-level-bar">
              <div class="audio-meter-fill" id="mic-level-fill"></div>
            </div>
            <span id="mic-level-label" class="field-hint">Speak into your microphone to verify audio capture.</span>
          </div>

          <div class="form-stack" style="margin-top: 1rem;">
            <div class="field">
              <label for="select-cam">Camera source</label>
              <select id="select-cam"></select>
            </div>
            <div class="field">
              <label for="select-mic">Microphone source</label>
              <select id="select-mic"></select>
            </div>
          </div>
        </section>
      </div>
    `,
    mount: () => {
      let previewStream = null;
      let audioCtx = null;
      let levelRaf = null;
      let micWanted = profile?.default_mic_on !== false;
      let camWanted = profile?.default_cam_on !== false;
      let lookedUpMeeting = null;
      let createdMeeting = null;

      const feedback = document.getElementById('lobby-feedback');
      const tabCreate = document.getElementById('tab-create');
      const tabJoin = document.getElementById('tab-join');
      const createForm = document.getElementById('create-meeting-form');
      const joinPanel = document.getElementById('join-meeting-panel');

      const switchTab = (tab) => {
        const isJoin = tab === 'join';
        tabCreate.setAttribute('aria-selected', String(!isJoin));
        tabJoin.setAttribute('aria-selected', String(isJoin));
        createForm.hidden = isJoin;
        joinPanel.hidden = !isJoin;
        document.getElementById('created-meeting-card').hidden = true;
        feedback.innerHTML = '';
      };

      tabCreate.addEventListener('click', () => switchTab('create'));
      tabJoin.addEventListener('click', () => switchTab('join'));

      const modeSelect = document.getElementById('m-mode');
      const schedWrap = document.getElementById('schedule-dt-wrap');
      modeSelect.addEventListener('change', () => {
        schedWrap.hidden = modeSelect.value !== 'scheduled';
      });

      const stopPreview = async () => {
        if (levelRaf) cancelAnimationFrame(levelRaf);
        if (previewStream) {
          for (const t of previewStream.getTracks()) t.stop();
          previewStream = null;
        }
        if (audioCtx) {
          await audioCtx.close().catch(() => {});
          audioCtx = null;
        }
      };

      const startDevicePreview = async () => {
        await stopPreview();
        const badge = document.getElementById('perm-status-badge');
        const videoEl = document.getElementById('lobby-video-preview');
        const offOverlay = document.getElementById('lobby-video-off');
        const camSelect = document.getElementById('select-cam');
        const micSelect = document.getElementById('select-mic');

        if (!navigator.mediaDevices?.getUserMedia) {
          badge.className = 'badge badge-warning';
          badge.textContent = 'MediaDevices unavailable';
          return;
        }

        try {
          const camId = camSelect.value || undefined;
          const micId = micSelect.value || undefined;

          previewStream = await navigator.mediaDevices.getUserMedia({
            video: camWanted ? (camId ? { deviceId: { exact: camId } } : true) : false,
            audio: micWanted ? (micId ? { deviceId: { exact: micId } } : true) : false
          });

          badge.className = 'badge badge-success';
          badge.textContent = 'Devices Ready';
          videoEl.srcObject = camWanted ? previewStream : null;
          offOverlay.hidden = camWanted && previewStream.getVideoTracks().length > 0;

          const devices = await navigator.mediaDevices.enumerateDevices();
          const cams = devices.filter((d) => d.kind === 'videoinput');
          const mics = devices.filter((d) => d.kind === 'audioinput');
          camSelect.innerHTML = cams.length
            ? cams.map((d, i) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === camId ? 'selected' : ''}>${escapeHtml(d.label || `Camera ${i + 1}`)}</option>`).join('')
            : '<option value="">No camera detected</option>';
          micSelect.innerHTML = mics.length
            ? mics.map((d, i) => `<option value="${escapeHtml(d.deviceId)}" ${d.deviceId === micId ? 'selected' : ''}>${escapeHtml(d.label || `Microphone ${i + 1}`)}</option>`).join('')
            : '<option value="">No microphone detected</option>';

          if (micWanted && previewStream.getAudioTracks().length > 0) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) {
              audioCtx = new AudioCtx();
              const src = audioCtx.createMediaStreamSource(previewStream);
              const analyser = audioCtx.createAnalyser();
              analyser.fftSize = 256;
              src.connect(analyser);
              const data = new Uint8Array(analyser.frequencyBinCount);
              const fill = document.getElementById('mic-level-fill');
              const bar = document.getElementById('mic-level-bar');

              const tick = () => {
                analyser.getByteFrequencyData(data);
                const avg = data.reduce((a, b) => a + b, 0) / data.length;
                const pct = Math.min(100, Math.round((avg / 80) * 100));
                if (fill) fill.style.width = `${pct}%`;
                bar?.setAttribute('aria-valuenow', String(pct));
                levelRaf = requestAnimationFrame(tick);
              };
              tick();
            }
          }
        } catch (err) {
          badge.className = 'badge badge-danger';
          badge.textContent = 'Permission Denied / Unavailable';
          offOverlay.hidden = false;
        }
      };

      const micBtn = document.getElementById('toggle-preview-mic');
      const camBtn = document.getElementById('toggle-preview-cam');
      const syncPreviewButtons = () => {
        micBtn.setAttribute('aria-pressed', String(micWanted));
        micBtn.innerHTML = `${icon(micWanted ? 'mic' : 'micOff', 15)} ${micWanted ? 'Mic On' : 'Mic Off'}`;
        camBtn.setAttribute('aria-pressed', String(camWanted));
        camBtn.innerHTML = `${icon(camWanted ? 'video' : 'videoOff', 15)} ${camWanted ? 'Camera On' : 'Camera Off'}`;
      };
      syncPreviewButtons();

      micBtn.addEventListener('click', () => {
        micWanted = !micWanted;
        syncPreviewButtons();
        startDevicePreview();
      });
      camBtn.addEventListener('click', () => {
        camWanted = !camWanted;
        syncPreviewButtons();
        startDevicePreview();
      });
      document.getElementById('recheck-devices-btn').addEventListener('click', startDevicePreview);
      document.getElementById('select-cam').addEventListener('change', startDevicePreview);
      document.getElementById('select-mic').addEventListener('change', startDevicePreview);

      startDevicePreview();

      // Create Meeting submit
      createForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        feedback.innerHTML = '';
        const btn = document.getElementById('create-meeting-btn');
        btn.disabled = true;

        try {
          const rawInvites = document.getElementById('m-invites').value;
          const invited_emails = rawInvites
            .split(/[\s,;]+/)
            .map((s) => s.trim())
            .filter(Boolean);

          const scheduledInput = document.getElementById('m-scheduled-for').value;
          const mode = modeSelect.value;

          const body = {
            title: document.getElementById('m-title').value.trim(),
            description: document.getElementById('m-description').value.trim(),
            agenda: document.getElementById('m-agenda').value.trim(),
            mode,
            scheduled_for: mode === 'scheduled' && scheduledInput ? new Date(scheduledInput).toISOString() : null,
            access_type: document.getElementById('m-access').value,
            invited_emails,
            transcription_enabled: document.getElementById('m-transcription').checked
          };

          const result = await apiRequest('/api/meetings', { method: 'POST', body });
          createdMeeting = result.meeting;

          const card = document.getElementById('created-meeting-card');
          document.getElementById('created-title').textContent = createdMeeting.title;
          document.getElementById('created-code').textContent = createdMeeting.meeting_code;
          document.getElementById('created-meta').textContent =
            mode === 'scheduled'
              ? `Scheduled for ${formatDateTime(createdMeeting.scheduled_for)}`
              : 'Active instant room ready to enter.';
          card.hidden = false;

          showToast(`Meeting ${createdMeeting.meeting_code} created.`, 'success');
        } catch (err) {
          feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        } finally {
          btn.disabled = false;
        }
      });

      document.getElementById('copy-share-link').addEventListener('click', async () => {
        if (!createdMeeting) return;
        const link = `${window.location.origin}/meetings?code=${createdMeeting.meeting_code}`;
        await navigator.clipboard.writeText(link).catch(() => {});
        showToast('Shareable meeting link copied to clipboard.', 'success');
      });

      const storeLobbyPrefs = () => {
        sessionStorage.setItem(
          'vyra.lobbyPrefs',
          JSON.stringify({
            micOn: micWanted,
            camOn: camWanted,
            camId: document.getElementById('select-cam').value || '',
            micId: document.getElementById('select-mic').value || ''
          })
        );
      };

      document.getElementById('enter-created-room').addEventListener('click', () => {
        if (!createdMeeting) return;
        storeLobbyPrefs();
        navigate(`/room/${createdMeeting.id}`);
      });

      // Extract meeting code if user pasted full URL
      const extractIdentifier = (raw) => {
        const trimmed = raw.trim();
        try {
          if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
            const url = new URL(trimmed);
            const codeParam = url.searchParams.get('code');
            if (codeParam) return codeParam;
            const parts = url.pathname.split('/').filter(Boolean);
            return parts[parts.length - 1] || trimmed;
          }
        } catch {
          // Ignore URL parse error
        }
        return trimmed;
      };

      const runLookup = async (rawIdentifier) => {
        feedback.innerHTML = '';
        const identifier = extractIdentifier(rawIdentifier);
        if (!identifier) return;

        try {
          const res = await apiRequest(`/api/meetings/lookup/${encodeURIComponent(identifier)}`);
          lookedUpMeeting = res.meeting;
          const previewCard = document.getElementById('join-preview-card');
          document.getElementById('jp-title').textContent = res.meeting.title;
          document.getElementById('jp-code').textContent = res.meeting.meeting_code;
          document.getElementById('jp-host').textContent = `Host: ${res.meeting.host_name} · Status: ${res.meeting.status}`;
          document.getElementById('jp-desc').textContent = res.meeting.description || res.meeting.agenda || 'No agenda provided.';

          const banner = document.getElementById('jp-access-banner');
          const joinBtn = document.getElementById('join-now-btn');

          if (res.meeting.status === 'ended') {
            banner.innerHTML = `<div class="alert-banner is-warning">This meeting has ended. You can view its report in Meeting History if you were a member.</div>`;
            joinBtn.disabled = true;
          } else if (!res.membership.canRequestJoin) {
            banner.innerHTML = `<div class="alert-banner is-error">This is a private invite-only meeting and your email is not on the invitation list.</div>`;
            joinBtn.disabled = true;
          } else if (res.meeting.access_type === 'approval_required' && !res.membership.isHost && res.membership.participantStatus !== 'admitted') {
            banner.innerHTML = `<div class="alert-banner is-warning">Host approval is required. Clicking Join will place you in the waiting room until admitted.</div>`;
            joinBtn.disabled = false;
          } else {
            banner.innerHTML = `<div class="alert-banner is-success">Access verified. You are ready to enter the meeting room.</div>`;
            joinBtn.disabled = false;
          }

          previewCard.hidden = false;
        } catch (err) {
          document.getElementById('join-preview-card').hidden = true;
          feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        }
      };

      document.getElementById('lookup-meeting-form').addEventListener('submit', (e) => {
        e.preventDefault();
        runLookup(document.getElementById('join-code').value);
      });

      if (presetCode) {
        runLookup(presetCode);
      }

      document.getElementById('join-now-btn').addEventListener('click', async () => {
        if (!lookedUpMeeting) return;
        const btn = document.getElementById('join-now-btn');
        btn.disabled = true;
        btn.textContent = 'Joining...';
        feedback.innerHTML = '';

        try {
          const displayName = document.getElementById('jp-display-name').value.trim();
          const consent = document.getElementById('jp-consent').checked;

          const res = await apiRequest(`/api/meetings/${encodeURIComponent(lookedUpMeeting.id)}/join`, {
            method: 'POST',
            body: {
              display_name: displayName || undefined,
              transcription_consent: consent
            }
          });

          storeLobbyPrefs();

          if (!res.waitingApproval) {
            navigate(`/room/${res.meeting.id}`);
            return;
          }

          // Waiting room flow with real-time Socket.io admission listener
          feedback.innerHTML = `
            <div class="alert-banner is-warning" role="status">
              Waiting for host approval to enter <strong>${escapeHtml(res.meeting.title)}</strong>. Stay on this page—you will enter automatically once admitted.
            </div>
          `;
          btn.textContent = 'Waiting for Host...';

          const socket = await connectSocket();
          socket.emit('waiting-room:subscribe', { meetingId: res.meeting.id });
          socket.once('waiting-room:decision', (payload) => {
            if (payload.meetingId !== res.meeting.id) return;
            if (payload.status === 'admitted') {
              showToast('Host admitted you to the meeting.', 'success');
              navigate(`/room/${res.meeting.id}`);
            } else {
              feedback.innerHTML = `<div class="alert-banner is-error" role="alert">The host denied entry to this meeting.</div>`;
              btn.disabled = false;
              btn.textContent = 'Join Meeting';
            }
          });
        } catch (err) {
          feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
          btn.disabled = false;
          btn.textContent = 'Join Meeting';
        }
      });

      return () => {
        stopPreview();
      };
    }
  };
}
