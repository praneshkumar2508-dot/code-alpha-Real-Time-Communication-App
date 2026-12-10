import { icon } from './Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';
import { showToast } from '../core/toast.js';

export function mountRoomIntelligence({ panel, meetingId, socket, isHost, initialMeeting, initialParticipant }) {
  let transcriptionEnabled = Boolean(initialMeeting?.transcription_enabled);
  let myConsent = Boolean(initialParticipant?.transcription_consent);
  let recognition = null;
  let recognizing = false;
  let transcripts = [];
  let notes = [];

  panel.innerHTML = `
    <div class="card" style="padding: 0.85rem; display: flex; flex-direction: column; gap: 0.65rem;">
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;">
        <strong style="font-size: 0.92rem;">Privacy &amp; Transcription</strong>
        <span class="badge ${transcriptionEnabled ? 'badge-success' : 'badge-warning'}" id="intel-tx-badge">
          ${transcriptionEnabled ? 'Enabled' : 'Off'}
        </span>
      </div>

      ${
        isHost
          ? `<div class="checkbox-row">
              <input type="checkbox" id="intel-host-tx-toggle" ${transcriptionEnabled ? 'checked' : ''}>
              <label for="intel-host-tx-toggle" style="font-size: 0.84rem;">Host: Enable meeting transcription</label>
            </div>`
          : ''
      }

      <div class="checkbox-row">
        <input type="checkbox" id="intel-consent-toggle" ${myConsent ? 'checked' : ''}>
        <label for="intel-consent-toggle" style="font-size: 0.84rem;">I consent to live speech transcription</label>
      </div>

      <div style="display: flex; flex-wrap: wrap; gap: 0.45rem;">
        <button type="button" class="btn btn-secondary btn-sm" id="intel-speech-btn">Start Live Captions</button>
        <button type="button" class="btn btn-primary btn-sm" id="intel-extract-btn">${icon('sparkles', 14)} Analyze Now</button>
      </div>
    </div>

    <form id="intel-note-form" class="card" style="padding: 0.85rem; display: flex; flex-direction: column; gap: 0.5rem;">
      <label for="intel-note-input" style="font-size: 0.84rem;">Meeting Note or Bookmark</label>
      <textarea id="intel-note-input" rows="2" placeholder="Capture a key decision, action item, or moment..." style="min-block-size: 64px;" required></textarea>
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem;">
        <label class="checkbox-row" style="align-items: center; font-size: 0.82rem;">
          <input type="checkbox" id="intel-note-bookmark"> Bookmark moment
        </label>
        <button type="submit" class="btn btn-secondary btn-sm">${icon('bookmark', 14)} Save Note</button>
      </div>
    </form>

    <section aria-label="Live transcript and notes" style="display: flex; flex-direction: column; gap: 0.65rem;">
      <h3 style="font-size: 0.9rem;">Live Transcript &amp; Notes</h3>
      <div id="intel-feed" style="display: flex; flex-direction: column; gap: 0.5rem;"></div>
    </section>
  `;

  const feedEl = panel.querySelector('#intel-feed');
  const txBadge = panel.querySelector('#intel-tx-badge');
  const speechBtn = panel.querySelector('#intel-speech-btn');

  const renderFeed = () => {
    const merged = [
      ...transcripts.map((t) => ({
        type: 'transcript',
        created_at: t.created_at,
        author: t.speaker_name,
        text: t.text,
        bookmark: t.is_bookmarked
      })),
      ...notes.map((n) => ({
        type: 'note',
        created_at: n.created_at,
        author: n.author_name,
        text: n.content,
        bookmark: n.is_bookmark
      }))
    ].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    if (merged.length === 0) {
      feedEl.innerHTML = `<p class="text-muted" style="font-size: 0.84rem;">No transcript lines or notes yet.</p>`;
      return;
    }

    feedEl.innerHTML = merged
      .slice(-40)
      .map(
        (item) => `
          <article class="card" style="padding: 0.55rem 0.7rem; background: var(--bg-subtle); box-shadow: none;">
            <div style="display: flex; justify-content: space-between; gap: 0.4rem; font-size: 0.76rem;">
              <strong>${escapeHtml(item.author)}</strong>
              <span class="badge ${item.bookmark ? 'badge-warning' : ''}">${item.bookmark ? 'Bookmark' : item.type}</span>
            </div>
            <p style="margin-top: 0.25rem; font-size: 0.85rem;">${escapeHtml(item.text)}</p>
          </article>
        `
      )
      .join('');
  };

  apiRequest(`/api/meetings/${meetingId}/intelligence`)
    .then((res) => {
      transcripts = res.transcripts || [];
      notes = res.notes || [];
      renderFeed();
    })
    .catch(() => {});

  const stopSpeech = () => {
    recognizing = false;
    speechBtn.textContent = 'Start Live Captions';
    if (recognition) {
      const rec = recognition;
      recognition = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
    }
  };

  panel.querySelector('#intel-host-tx-toggle')?.addEventListener('change', async (e) => {
    try {
      const res = await apiRequest(`/api/meetings/${meetingId}/transcription`, {
        method: 'PATCH',
        body: { transcription_enabled: e.target.checked }
      });
      transcriptionEnabled = res.meeting.transcription_enabled;
      txBadge.className = `badge ${transcriptionEnabled ? 'badge-success' : 'badge-warning'}`;
      txBadge.textContent = transcriptionEnabled ? 'Enabled' : 'Off';
      if (!transcriptionEnabled) stopSpeech();
    } catch (err) {
      e.target.checked = transcriptionEnabled;
      showToast(err.message, 'error');
    }
  });

  panel.querySelector('#intel-consent-toggle').addEventListener('change', async (e) => {
    try {
      const res = await apiRequest(`/api/meetings/${meetingId}/consent`, {
        method: 'PATCH',
        body: { transcription_consent: e.target.checked }
      });
      myConsent = res.participant.transcription_consent;
      if (!myConsent) stopSpeech();
      showToast(myConsent ? 'Transcription consent granted.' : 'Transcription consent withdrawn.', 'info');
    } catch (err) {
      e.target.checked = myConsent;
      showToast(err.message, 'error');
    }
  });

  speechBtn.addEventListener('click', () => {
    if (recognizing) {
      stopSpeech();
      return;
    }
    if (!transcriptionEnabled) {
      showToast('Host must enable transcription first.', 'warning');
      return;
    }
    if (!myConsent) {
      showToast('Please grant transcription consent before starting live captions.', 'warning');
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Browser speech recognition is unavailable here. Use Meeting Notes below to capture points.', 'warning');
      return;
    }

    window.dispatchEvent(new CustomEvent('vyra:speech-active', { detail: { source: 'room-intelligence' } }));

    recognition = new SpeechRec();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onresult = async (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          const text = event.results[i][0]?.transcript?.trim();
          if (text) {
            apiRequest(`/api/meetings/${meetingId}/transcript`, {
              method: 'POST',
              body: { text, timestamp_ms: Date.now() }
            }).catch(() => {});
          }
        }
      }
    };

    recognition.onerror = () => {
      stopSpeech();
    };
    recognition.onend = () => {
      if (recognizing) {
        try {
          recognition.start();
        } catch {
          stopSpeech();
        }
      }
    };

    recognizing = true;
    speechBtn.textContent = 'Stop Live Captions';
    recognition.start();
  });

  panel.querySelector('#intel-note-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = panel.querySelector('#intel-note-input');
    const bookmark = panel.querySelector('#intel-note-bookmark');
    const content = input.value.trim();
    if (!content) return;
    try {
      const res = await apiRequest(`/api/meetings/${meetingId}/notes`, {
        method: 'POST',
        body: { content, is_bookmark: bookmark.checked }
      });
      if (!notes.some((n) => n.id === res.note.id)) {
        notes.push(res.note);
        renderFeed();
      }
      input.value = '';
      bookmark.checked = false;
      showToast('Saved to meeting notes.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  panel.querySelector('#intel-extract-btn').addEventListener('click', async () => {
    const btn = panel.querySelector('#intel-extract-btn');
    btn.disabled = true;
    try {
      const res = await apiRequest(`/api/meetings/${meetingId}/intelligence/generate`, { method: 'POST' });
      showToast(
        `Generated summary (${res.decisions.length} decisions, ${res.actionItems.length} suggested tasks).`,
        'success'
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  const onTranscript = (seg) => {
    if (!seg || transcripts.some((t) => t.id === seg.id)) return;
    transcripts.push(seg);
    renderFeed();
  };
  const onNote = (note) => {
    if (!note || notes.some((n) => n.id === note.id)) return;
    notes.push(note);
    renderFeed();
  };
  const onTxToggled = ({ transcription_enabled }) => {
    transcriptionEnabled = Boolean(transcription_enabled);
    txBadge.className = `badge ${transcriptionEnabled ? 'badge-success' : 'badge-warning'}`;
    txBadge.textContent = transcriptionEnabled ? 'Enabled' : 'Off';
    const hostChk = panel.querySelector('#intel-host-tx-toggle');
    if (hostChk) hostChk.checked = transcriptionEnabled;
    if (!transcriptionEnabled) stopSpeech();
  };

  const onOtherSpeechActive = (ev) => {
    if (ev?.detail?.source && ev.detail.source !== 'room-intelligence' && recognizing) {
      stopSpeech();
    }
  };
  window.addEventListener('vyra:speech-active', onOtherSpeechActive);

  socket?.on('intel:transcript', onTranscript);
  socket?.on('intel:note', onNote);
  socket?.on('intel:transcription-toggled', onTxToggled);

  return () => {
    window.removeEventListener('vyra:speech-active', onOtherSpeechActive);
    stopSpeech();
    socket?.off('intel:transcript', onTranscript);
    socket?.off('intel:note', onNote);
    socket?.off('intel:transcription-toggled', onTxToggled);
  };
}
