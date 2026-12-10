import { icon } from './Icons.js';
import { apiRequest } from '../core/api.js';
import { getLanguageMeta, getSupportedLanguages } from '../core/languages.js';
import { escapeHtml } from '../core/sanitize.js';
import { getState } from '../core/store.js';
import { showToast } from '../core/toast.js';

export function mountLiveSubtitles({ container, overlayEl, meetingId, socket: initialSocket = null }) {
  const languages = getSupportedLanguages();
  const translationConfigured = Boolean(getState().config?.capabilities?.translationConfigured);

  let enabled = false;
  let sourceLang = 'en';
  let targetLang = 'ta';
  let textSize = localStorage.getItem('vyra.subtitleSize') || 'md';
  let persistTranscript = false;
  let recognizing = false;
  let starting = false;
  let abortedCount = 0;
  let restartTimer = null;
  let recognition = null;
  let socket = initialSocket;
  let interimLine = '';
  let utterances = [];

  container.innerHTML = `
    <div class="subtitles-bar" role="region" aria-label="Language and live subtitles controls">
      <div class="subtitles-bar-header">
        <div style="display: flex; align-items: center; gap: 0.55rem; flex-wrap: wrap;">
          <strong style="font-size: 0.92rem;">Language Bridge &amp; Live Subtitles</strong>
          <span class="badge ${translationConfigured ? 'badge-success' : 'badge-warning'}" id="sub-provider-badge">
            ${translationConfigured ? 'Translator Ready' : 'Translator Unconfigured'}
          </span>
          <span class="badge badge-accent" id="sub-audio-badge" hidden>
            Audio processing active
          </span>
        </div>

        <label class="checkbox-row" style="align-items: center; font-size: 0.84rem;">
          <input type="checkbox" id="sub-enable-toggle">
          <span>Show live subtitles</span>
        </label>
      </div>

      <div class="subtitles-controls-grid">
        <div class="field">
          <label for="sub-source-lang">Spoken language</label>
          <select id="sub-source-lang">
            ${languages
              .map(
                (l) =>
                  `<option value="${escapeHtml(l.code)}" ${l.code === sourceLang ? 'selected' : ''}>${escapeHtml(l.name)} (${escapeHtml(l.nativeName)})</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="field">
          <label for="sub-target-lang">Subtitle display language</label>
          <select id="sub-target-lang">
            ${languages
              .map(
                (l) =>
                  `<option value="${escapeHtml(l.code)}" ${l.code === targetLang ? 'selected' : ''}>${escapeHtml(l.name)} (${escapeHtml(l.nativeName)})</option>`
              )
              .join('')}
          </select>
        </div>

        <div class="field">
          <label for="sub-size-select">Subtitle text size</label>
          <select id="sub-size-select">
            <option value="sm" ${textSize === 'sm' ? 'selected' : ''}>Small</option>
            <option value="md" ${textSize === 'md' ? 'selected' : ''}>Medium</option>
            <option value="lg" ${textSize === 'lg' ? 'selected' : ''}>Large</option>
          </select>
        </div>

        <div style="display: flex; align-items: flex-end; gap: 0.5rem;">
          <button type="button" class="btn btn-primary btn-sm" id="sub-mic-btn" style="width: 100%;">
            ${icon('mic', 15)} Start Live Speech
          </button>
        </div>
      </div>

      <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;">
        <label class="checkbox-row" style="align-items: center; font-size: 0.8rem;">
          <input type="checkbox" id="sub-persist-consent">
          <span>Save recognized lines to meeting transcript (when host transcription is enabled)</span>
        </label>
        <span class="text-muted" style="font-size: 0.76rem;">
          Privacy: Raw meeting audio is never recorded or stored.
        </span>
      </div>

      <div id="sub-feedback" aria-live="polite"></div>
    </div>
  `;

  const enableToggle = container.querySelector('#sub-enable-toggle');
  const sourceSelect = container.querySelector('#sub-source-lang');
  const targetSelect = container.querySelector('#sub-target-lang');
  const sizeSelect = container.querySelector('#sub-size-select');
  const micBtn = container.querySelector('#sub-mic-btn');
  const persistChk = container.querySelector('#sub-persist-consent');
  const audioBadge = container.querySelector('#sub-audio-badge');
  const feedbackEl = container.querySelector('#sub-feedback');

  const showSubFeedback = (message, variant = 'warning') => {
    if (!feedbackEl) return;
    if (!message) {
      feedbackEl.innerHTML = '';
      return;
    }
    feedbackEl.innerHTML = `<div class="alert-banner is-${variant}" role="${variant === 'error' ? 'alert' : 'status'}" style="margin-top: 0.35rem;">${escapeHtml(message)}</div>`;
  };

  const renderOverlay = () => {
    if (!overlayEl) return;
    overlayEl.hidden = !enabled;
    overlayEl.dataset.size = textSize;

    if (!enabled) return;

    const recent = utterances.slice(-2);
    if (recent.length === 0 && !interimLine) {
      overlayEl.innerHTML = `
        <div class="subtitle-empty">
          <span>Subtitles active (${escapeHtml(getLanguageMeta(sourceLang).name)} → ${escapeHtml(getLanguageMeta(targetLang).name)}). Click <strong>Start Live Speech</strong> to begin real-time speech transcription and translation.</span>
        </div>
      `;
      return;
    }

    overlayEl.innerHTML = `
      ${recent
        .map((u) => {
          const srcName = getLanguageMeta(u.sourceLang).name;
          const tgtName = getLanguageMeta(targetLang).name;
          const translated =
            u.sourceLang === targetLang
              ? u.originalText
              : u.translations?.[targetLang] || null;

          return `
            <div class="subtitle-cue">
              <div class="subtitle-cue-meta">
                <strong>${escapeHtml(u.speakerName)}</strong>
                <span class="badge">${escapeHtml(u.sourceLang.toUpperCase())} → ${escapeHtml(targetLang.toUpperCase())}</span>
              </div>
              <div class="subtitle-original">
                <span class="subtitle-tag">Original (${escapeHtml(srcName)}):</span>
                <span>${escapeHtml(u.originalText)}</span>
              </div>
              ${
                translated
                  ? `<div class="subtitle-translated">
                      <span class="subtitle-tag">Translated (${escapeHtml(tgtName)}):</span>
                      <span>${escapeHtml(translated)}</span>
                    </div>`
                  : u.translationError
                    ? `<div class="subtitle-error-note">${escapeHtml(u.translationError.message)}</div>`
                    : u.translating
                      ? `<div class="subtitle-pending">Translating into ${escapeHtml(tgtName)}...</div>`
                      : ''
              }
            </div>
          `;
        })
        .join('')}
      ${
        interimLine
          ? `<div class="subtitle-cue is-interim">
              <div class="subtitle-original">Listening (${escapeHtml(getLanguageMeta(sourceLang).name)}): ${escapeHtml(interimLine)}</div>
            </div>`
          : ''
      }
    `;
  };

  const upsertUtterance = (item) => {
    const idx = utterances.findIndex((u) => u.id === item.id);
    if (idx >= 0) {
      utterances[idx] = { ...utterances[idx], ...item };
    } else {
      utterances.push(item);
      if (utterances.length > 20) utterances = utterances.slice(-20);
    }
    renderOverlay();
  };

  const ensureViewerTranslation = async (utterance) => {
    if (!utterance || utterance.sourceLang === targetLang) return;
    if (utterance.translations?.[targetLang] || utterance.translating) return;

    utterance.translating = true;
    renderOverlay();

    try {
      const res = await apiRequest(`/api/meetings/${meetingId}/translate`, {
        method: 'POST',
        body: {
          text: utterance.originalText,
          sourceLang: utterance.sourceLang,
          targetLang
        }
      });
      utterance.translations = {
        ...(utterance.translations || {}),
        [targetLang]: res.translatedText
      };
      utterance.translationError = null;
    } catch (err) {
      utterance.translationError = {
        code: err.code || 'TRANSLATION_FAILED',
        message: err.message
      };
    } finally {
      utterance.translating = false;
      renderOverlay();
    }
  };

  const stopSpeech = () => {
    recognizing = false;
    starting = false;
    interimLine = '';
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (audioBadge) audioBadge.hidden = true;
    if (micBtn) {
      micBtn.innerHTML = `${icon('mic', 15)} Start Live Speech`;
      micBtn.className = 'btn btn-primary btn-sm';
    }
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
          // Ignore stop errors
        }
      }
    }
    renderOverlay();
  };

  const ensureMicPermissionForSpeech = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return true;

    let permState = 'prompt';
    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({ name: 'microphone' });
        permState = status.state || 'prompt';
      } catch {
        permState = 'prompt';
      }
    }

    if (permState === 'granted') {
      return true;
    }

    if (permState === 'denied') {
      showSubFeedback(
        'Microphone permission is blocked in your browser settings. Allow microphone access and click Start Live Speech again.',
        'error'
      );
      return false;
    }

    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const t of probe.getTracks()) t.stop();
      // Give the browser audio pipeline a brief moment to release the temporary probe track
      await new Promise((r) => setTimeout(r, 180));
      return true;
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      showSubFeedback(
        denied
          ? 'Microphone permission was denied. Allow microphone access in your browser settings to use live speech translation.'
          : `Unable to access microphone: ${err?.message || 'Device unavailable'}`,
        'error'
      );
      return false;
    }
  };

  const startSpeech = async () => {
    if (starting) return;
    starting = true;
    try {
      showSubFeedback('');
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        showSubFeedback(
          'Speech-to-text requires the Web Speech API (available in Chrome or Microsoft Edge).',
          'error'
        );
        return;
      }

      // Stop any competing SpeechRecognition session (e.g. Sidebar Live Captions)
      window.dispatchEvent(new CustomEvent('vyra:speech-active', { detail: { source: 'live-subtitles' } }));

      if (recognition) {
        stopSpeech();
        await new Promise((r) => setTimeout(r, 150));
      }

      const permitted = await ensureMicPermissionForSpeech();
      if (!permitted) return;

      if (!enabled) {
        enabled = true;
        enableToggle.checked = true;
      }

      if (!translationConfigured && sourceLang !== targetLang) {
        showSubFeedback(
          'Translation API credentials are not configured on the backend. Original speech transcription will display, while translation requires GOOGLE_TRANSLATE_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, or TRANSLATION_API_URL.',
          'warning'
        );
      }

      const locale = getLanguageMeta(sourceLang).speechLocale || 'en-US';
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = locale;
      recognition = rec;
      abortedCount = 0;

      let lastAbortError = false;

      rec.onresult = (event) => {
        abortedCount = 0;
        lastAbortError = false;
        let currentInterim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result[0]?.transcript?.trim();
          if (!transcript) continue;
          if (result.isFinal) {
            interimLine = '';
            apiRequest(`/api/meetings/${meetingId}/subtitles`, {
              method: 'POST',
              body: {
                text: transcript,
                sourceLang,
                targetLang,
                persist: persistTranscript,
                timestamp_ms: Date.now()
              }
            })
              .then((res) => {
                if (res?.utterance) {
                  upsertUtterance(res.utterance);
                  if (res.utterance.translationError) {
                    showSubFeedback(res.utterance.translationError.message, 'warning');
                  }
                }
              })
              .catch((err) => {
                showSubFeedback(err.message || 'Unable to process live subtitle.', 'error');
              });
          } else {
            currentInterim += `${transcript} `;
          }
        }
        interimLine = currentInterim.trim();
        renderOverlay();
      };

      rec.onerror = (event) => {
        if (!recognizing || recognition !== rec) return;
        const errCode = event?.error || 'unknown';
        if (errCode === 'no-speech') return;
        if (errCode === 'aborted') {
          abortedCount += 1;
          lastAbortError = true;
          if (abortedCount >= 3) {
            stopSpeech();
            showSubFeedback(
              'Speech recognition was interrupted repeatedly (aborted). Check that no other tab or app is holding the microphone, use Chrome or Edge (Brave blocks Web Speech), and click Start Live Speech again.',
              'warning'
            );
          }
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          showSubFeedback('Microphone permission was denied for speech recognition.', 'error');
          stopSpeech();
        } else if (errCode === 'language-not-supported') {
          showSubFeedback(`Browser speech recognition does not support ${getLanguageMeta(sourceLang).name} (${locale}).`, 'error');
          stopSpeech();
        } else if (errCode === 'audio-capture') {
          showSubFeedback('No working microphone was detected for speech recognition.', 'error');
          stopSpeech();
        } else if (errCode === 'network') {
          showSubFeedback(
            'Speech recognition network service was unreachable (check internet connection, or switch to Chrome/Edge if using a privacy browser like Brave).',
            'warning'
          );
          stopSpeech();
        } else {
          showSubFeedback(`Speech recognition error: ${errCode}`, 'error');
          stopSpeech();
        }
      };

      rec.onend = () => {
        if (!recognizing || recognition !== rec) return;
        const delayMs = lastAbortError ? 400 : 220;
        lastAbortError = false;
        if (restartTimer) clearTimeout(restartTimer);
        restartTimer = setTimeout(() => {
          restartTimer = null;
          if (!recognizing || recognition !== rec) return;
          try {
            rec.start();
          } catch {
            stopSpeech();
          }
        }, delayMs);
      };

      recognizing = true;
      if (audioBadge) audioBadge.hidden = false;
      micBtn.innerHTML = `${icon('micOff', 15)} Stop Live Speech`;
      micBtn.className = 'btn btn-danger btn-sm';
      rec.start();
      renderOverlay();
    } catch (err) {
      stopSpeech();
      showSubFeedback(err.message || 'Unable to start speech recognition.', 'error');
    } finally {
      starting = false;
    }
  };

  enableToggle.addEventListener('change', () => {
    enabled = enableToggle.checked;
    if (!enabled && recognizing) {
      stopSpeech();
    }
    renderOverlay();
  });

  sourceSelect.addEventListener('change', () => {
    sourceLang = sourceSelect.value;
    if (recognizing) {
      stopSpeech();
      setTimeout(() => startSpeech(), 200);
    } else {
      renderOverlay();
    }
  });

  targetSelect.addEventListener('change', async () => {
    targetLang = targetSelect.value;
    showSubFeedback('');
    renderOverlay();
    for (const u of utterances.slice(-2)) {
      await ensureViewerTranslation(u);
    }
  });

  sizeSelect.addEventListener('change', () => {
    textSize = sizeSelect.value;
    localStorage.setItem('vyra.subtitleSize', textSize);
    renderOverlay();
  });

  persistChk.addEventListener('change', () => {
    persistTranscript = persistChk.checked;
  });

  micBtn.addEventListener('click', () => {
    if (recognizing) {
      stopSpeech();
    } else {
      startSpeech();
    }
  });

  const onRemoteSubtitle = (utterance) => {
    if (!utterance) return;
    upsertUtterance(utterance);
    if (enabled) {
      ensureViewerTranslation(utterance);
    }
  };

  let boundSocket = null;
  const attachSocket = (nextSocket) => {
    if (!nextSocket || boundSocket === nextSocket) return;
    if (boundSocket) boundSocket.off('subtitle:utterance', onRemoteSubtitle);
    socket = nextSocket;
    boundSocket = nextSocket;
    boundSocket.on('subtitle:utterance', onRemoteSubtitle);
  };

  const onOtherSpeechActive = (ev) => {
    if (ev?.detail?.source && ev.detail.source !== 'live-subtitles' && recognizing) {
      stopSpeech();
    }
  };
  window.addEventListener('vyra:speech-active', onOtherSpeechActive);

  if (socket) attachSocket(socket);
  renderOverlay();

  return {
    attachSocket,
    setEnabled: (nextEnabled) => {
      enabled = Boolean(nextEnabled);
      enableToggle.checked = enabled;
      if (!enabled && recognizing) stopSpeech();
      renderOverlay();
    },
    destroy: () => {
      window.removeEventListener('vyra:speech-active', onOtherSpeechActive);
      stopSpeech();
      if (boundSocket) {
        boundSocket.off('subtitle:utterance', onRemoteSubtitle);
        boundSocket = null;
      }
    }
  };
}
