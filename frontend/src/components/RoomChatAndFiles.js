import { icon } from './Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime } from '../core/sanitize.js';
import { showToast } from '../core/toast.js';

function formatFileSize(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export function mountRoomChat({ panel, meetingId, socket }) {
  panel.innerHTML = `
    <div id="chat-messages-list" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 0.65rem;" aria-live="polite">
      <p class="text-muted" style="font-size: 0.88rem;">Loading chat history...</p>
    </div>
    <form id="chat-send-form" style="display: flex; gap: 0.45rem; padding-top: 0.5rem; border-top: 1px solid var(--border-subtle);">
      <label for="chat-input" class="visually-hidden">Chat message</label>
      <input type="text" id="chat-input" name="content" placeholder="Send a message..." maxlength="2000" autocomplete="off" required>
      <button type="submit" class="btn btn-primary btn-sm" aria-label="Send message">${icon('send', 15)}</button>
    </form>
  `;

  const listEl = panel.querySelector('#chat-messages-list');
  const formEl = panel.querySelector('#chat-send-form');
  const inputEl = panel.querySelector('#chat-input');
  let messages = [];

  const renderMessages = () => {
    if (messages.length === 0) {
      listEl.innerHTML = `<p class="text-muted" style="font-size: 0.88rem;">No messages yet. Start the conversation.</p>`;
      return;
    }
    listEl.innerHTML = messages
      .map(
        (m) => `
          <article class="card" style="padding: 0.65rem 0.8rem; background: var(--bg-subtle); box-shadow: none;">
            <div style="display: flex; justify-content: space-between; gap: 0.5rem; font-size: 0.78rem;">
              <strong style="color: var(--accent-primary);">${escapeHtml(m.sender_name)}</strong>
              <time class="text-muted">${escapeHtml(new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</time>
            </div>
            <p style="margin-top: 0.3rem; font-size: 0.9rem; word-break: break-word;">${escapeHtml(m.content)}</p>
          </article>
        `
      )
      .join('');
    listEl.scrollTop = listEl.scrollHeight;
  };

  apiRequest(`/api/meetings/${meetingId}/chat`)
    .then((res) => {
      messages = res.messages || [];
      renderMessages();
    })
    .catch((err) => {
      listEl.innerHTML = `<div class="alert-banner is-error">${escapeHtml(err.message)}</div>`;
    });

  const onIncoming = (msg) => {
    if (!msg || messages.some((m) => m.id === msg.id)) return;
    messages.push(msg);
    renderMessages();
  };
  socket?.on('chat:message', onIncoming);

  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.isComposing) {
      e.preventDefault();
    }
  });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = inputEl.value.trim();
    if (!text) return;
    inputEl.value = '';
    try {
      const res = await apiRequest(`/api/meetings/${meetingId}/chat`, {
        method: 'POST',
        body: { content: text }
      });
      onIncoming(res.message);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  return () => {
    socket?.off('chat:message', onIncoming);
  };
}

export function mountRoomFiles({ panel, meetingId, socket }) {
  panel.innerHTML = `
    <form id="file-upload-form" class="card" style="padding: 0.85rem; display: flex; flex-direction: column; gap: 0.65rem;">
      <label for="meeting-file-input">Share document or image (max 20 MB)</label>
      <input type="file" id="meeting-file-input" name="file" required>
      <button type="submit" class="btn btn-primary btn-sm" id="upload-file-btn">${icon('paperclip', 15)} Upload &amp; Share</button>
    </form>
    <div id="shared-files-list" style="display: flex; flex-direction: column; gap: 0.6rem;">
      <p class="text-muted" style="font-size: 0.88rem;">Loading shared files...</p>
    </div>
  `;

  const listEl = panel.querySelector('#shared-files-list');
  const formEl = panel.querySelector('#file-upload-form');
  const fileInput = panel.querySelector('#meeting-file-input');
  const uploadBtn = panel.querySelector('#upload-file-btn');
  let files = [];

  const renderFiles = () => {
    if (files.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="padding: 1.5rem 1rem;">
        <p class="text-muted" style="font-size: 0.88rem;">No files shared yet.</p>
      </div>`;
      return;
    }

    listEl.innerHTML = files
      .map(
        (f) => `
          <article class="meeting-row" style="padding: 0.7rem 0.85rem;">
            <div style="min-width: 0;">
              <strong style="font-size: 0.88rem; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(f.file_name)}</strong>
              <div class="text-muted" style="font-size: 0.78rem;">
                ${escapeHtml(formatFileSize(f.file_size))} · ${escapeHtml(f.uploader_name)} · ${escapeHtml(formatDateTime(f.created_at))}
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-download-file="${escapeHtml(f.id)}">
              ${icon('download', 14)} Download
            </button>
          </article>
        `
      )
      .join('');

    listEl.querySelectorAll('[data-download-file]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const { downloadUrl } = await apiRequest(
            `/api/meetings/${meetingId}/files/${btn.dataset.downloadFile}/download`
          );
          window.open(downloadUrl, '_blank', 'noopener,noreferrer');
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  };

  apiRequest(`/api/meetings/${meetingId}/files`)
    .then((res) => {
      files = res.files || [];
      renderFiles();
    })
    .catch((err) => {
      listEl.innerHTML = `<div class="alert-banner is-error">${escapeHtml(err.message)}</div>`;
    });

  const onFileAdded = (file) => {
    if (!file || files.some((f) => f.id === file.id)) return;
    files.unshift(file);
    renderFiles();
  };
  socket?.on('files:added', onFileAdded);

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const chosen = fileInput.files?.[0];
    if (!chosen) return;
    if (chosen.size > 20 * 1024 * 1024) {
      showToast('File exceeds the 20 MB limit.', 'error');
      return;
    }

    uploadBtn.disabled = true;
    uploadBtn.textContent = 'Uploading...';
    try {
      const formData = new FormData();
      formData.append('file', chosen);
      const res = await apiRequest(`/api/meetings/${meetingId}/files`, {
        method: 'POST',
        body: formData
      });
      onFileAdded(res.file);
      fileInput.value = '';
      showToast(`${chosen.name} shared with participants.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.innerHTML = `${icon('paperclip', 15)} Upload &amp; Share`;
    }
  });

  return () => {
    socket?.off('files:added', onFileAdded);
  };
}
