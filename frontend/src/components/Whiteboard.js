import { openModal } from './Modal.js';
import { apiRequest } from '../core/api.js';
import { showToast } from '../core/toast.js';

const LOGICAL_WIDTH = 1280;
const LOGICAL_HEIGHT = 720;
const CANVAS_BG = '#0d1322';
const PRESET_COLORS = ['#38bdf8', '#f8fafc', '#34d399', '#fbbf24', '#fb7185', '#818cf8'];

export function mountWhiteboard({ container, meetingId, socket: initialSocket = null }) {
  container.innerHTML = `
    <div class="whiteboard-toolbar" role="toolbar" aria-label="Whiteboard tools">
      <div class="wb-tool-group" role="group" aria-label="Drawing tools">
        <button type="button" class="btn btn-secondary btn-sm wb-tool is-active" data-tool="pen" aria-pressed="true">Pen</button>
        <button type="button" class="btn btn-secondary btn-sm wb-tool" data-tool="line" aria-pressed="false">Line</button>
        <button type="button" class="btn btn-secondary btn-sm wb-tool" data-tool="rect" aria-pressed="false">Rectangle</button>
        <button type="button" class="btn btn-secondary btn-sm wb-tool" data-tool="circle" aria-pressed="false">Circle</button>
        <button type="button" class="btn btn-secondary btn-sm wb-tool" data-tool="text" aria-pressed="false">Text</button>
        <button type="button" class="btn btn-secondary btn-sm wb-tool" data-tool="eraser" aria-pressed="false">Eraser</button>
      </div>

      <div class="wb-tool-group" role="group" aria-label="Color and brush size">
        <div class="wb-color-swatches" aria-label="Preset colors">
          ${PRESET_COLORS.map(
            (hex, idx) =>
              `<button type="button" class="wb-swatch ${idx === 0 ? 'is-active' : ''}" data-swatch="${hex}" style="background:${hex};" aria-label="Select color ${hex}"></button>`
          ).join('')}
        </div>
        <label style="display: inline-flex; align-items: center; gap: 0.35rem;">
          <span class="visually-hidden">Custom color</span>
          <input type="color" id="wb-color" value="#38bdf8" title="Custom color" style="width: 34px; min-block-size: 32px; padding: 2px; border-radius: 6px;">
        </label>

        <label style="display: inline-flex; align-items: center; gap: 0.35rem; margin-inline-start: 0.25rem;">
          <span class="text-muted" style="font-size: 0.8rem;">Size</span>
          <input type="range" id="wb-size" min="2" max="32" value="4" style="width: 82px; min-block-size: auto; padding: 0; border: 0;">
          <span id="wb-size-label" class="wb-size-value mono">4px</span>
        </label>
      </div>

      <div style="margin-inline-start: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem;">
        <span id="wb-status-badge" class="badge">Ready</span>
        <button type="button" class="btn btn-ghost btn-sm" id="wb-undo">Undo</button>
        <button type="button" class="btn btn-danger btn-sm" id="wb-clear">Clear</button>
        <button type="button" class="btn btn-secondary btn-sm" id="wb-save">Save</button>
        <button type="button" class="btn btn-primary btn-sm" id="wb-export">Export PNG</button>
      </div>
    </div>
    <div class="whiteboard-canvas-wrap">
      <canvas id="vyra-whiteboard-canvas" width="${LOGICAL_WIDTH}" height="${LOGICAL_HEIGHT}" aria-label="Shared collaborative drawing canvas"></canvas>
    </div>
  `;

  const canvas = container.querySelector('#vyra-whiteboard-canvas');
  const ctx = canvas.getContext('2d');
  const colorInput = container.querySelector('#wb-color');
  const sizeInput = container.querySelector('#wb-size');
  const sizeLabel = container.querySelector('#wb-size-label');
  const statusBadge = container.querySelector('#wb-status-badge');
  const saveBtn = container.querySelector('#wb-save');
  const undoBtn = container.querySelector('#wb-undo');
  const clearBtn = container.querySelector('#wb-clear');
  const swatches = container.querySelectorAll('.wb-swatch');

  let socket = initialSocket;
  let activeTool = 'pen';
  let strokes = [];
  let drawing = false;
  let activePointerId = null;
  let draftStroke = null;
  let dirty = false;

  const setStatus = (text, variant = '') => {
    if (!statusBadge) return;
    statusBadge.textContent = text;
    statusBadge.className = variant ? `badge badge-${variant}` : 'badge';
  };

  const syncActionButtons = () => {
    if (undoBtn) undoBtn.disabled = strokes.length === 0;
    if (clearBtn) clearBtn.disabled = strokes.length === 0;
  };

  const markDirty = () => {
    dirty = true;
    setStatus('Unsaved', 'warning');
    syncActionButtons();
  };

  function drawStroke(s) {
    if (!s) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = s.size || 4;

    if (s.tool === 'eraser') {
      ctx.strokeStyle = CANVAS_BG;
      ctx.lineWidth = (s.size || 4) * 3;
    } else {
      ctx.strokeStyle = s.color || '#38bdf8';
      ctx.fillStyle = s.color || '#38bdf8';
    }

    if ((s.tool === 'pen' || s.tool === 'eraser') && Array.isArray(s.points) && s.points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i += 1) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      if (s.points.length === 1) {
        ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
      }
      ctx.stroke();
    } else if (s.tool === 'line' && s.start && s.end) {
      ctx.beginPath();
      ctx.moveTo(s.start.x, s.start.y);
      ctx.lineTo(s.end.x, s.end.y);
      ctx.stroke();
    } else if (s.tool === 'rect' && s.start && s.end) {
      ctx.strokeRect(s.start.x, s.start.y, s.end.x - s.start.x, s.end.y - s.start.y);
    } else if (s.tool === 'circle' && s.start && s.end) {
      const rx = (s.end.x - s.start.x) / 2;
      const ry = (s.end.y - s.start.y) / 2;
      const cx = s.start.x + rx;
      const cy = s.start.y + ry;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.tool === 'text' && s.start && s.text) {
      const fontSize = Math.max(16, (s.size || 4) * 4);
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.fillText(s.text, s.start.x, s.start.y);
    }

    ctx.restore();
  }

  function redraw() {
    ctx.fillStyle = CANVAS_BG;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
    for (const s of strokes) {
      drawStroke(s);
    }
    if (draftStroke) {
      drawStroke(draftStroke);
    }
    syncActionButtons();
  }

  const getCoords = (e) => {
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || LOGICAL_WIDTH;
    const height = rect.height || LOGICAL_HEIGHT;
    const scaleX = LOGICAL_WIDTH / width;
    const scaleY = LOGICAL_HEIGHT / height;
    return {
      x: Math.max(0, Math.min(LOGICAL_WIDTH, Math.round((e.clientX - rect.left) * scaleX))),
      y: Math.max(0, Math.min(LOGICAL_HEIGHT, Math.round((e.clientY - rect.top) * scaleY)))
    };
  };

  // Tool switching
  container.querySelectorAll('.wb-tool').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTool = btn.dataset.tool;
      container.querySelectorAll('.wb-tool').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      canvas.style.cursor = activeTool === 'text' ? 'text' : 'crosshair';
    });
  });

  // Color swatches + picker
  const syncSwatches = (hex) => {
    const normalized = String(hex || '').toLowerCase();
    swatches.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.swatch.toLowerCase() === normalized);
    });
  };

  swatches.forEach((btn) => {
    btn.addEventListener('click', () => {
      colorInput.value = btn.dataset.swatch;
      syncSwatches(btn.dataset.swatch);
      if (activeTool === 'eraser') {
        container.querySelector('.wb-tool[data-tool="pen"]')?.click();
      }
    });
  });

  colorInput.addEventListener('input', () => {
    syncSwatches(colorInput.value);
    if (activeTool === 'eraser') {
      container.querySelector('.wb-tool[data-tool="pen"]')?.click();
    }
  });

  sizeInput.addEventListener('input', () => {
    if (sizeLabel) sizeLabel.textContent = `${sizeInput.value}px`;
  });

  const openTextDialog = (pt, color, size) => {
    openModal({
      title: 'Add Text to Whiteboard',
      contentHtml: `
        <form id="wb-text-form" class="form-stack">
          <div class="field">
            <label for="wb-text-input">Text</label>
            <input type="text" id="wb-text-input" maxlength="200" placeholder="Enter annotation..." required>
          </div>
          <div style="display: flex; justify-content: flex-end; gap: 0.6rem;">
            <button type="button" class="btn btn-secondary" id="wb-text-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Add Text</button>
          </div>
        </form>
      `,
      onMount: (body, close) => {
        const input = body.querySelector('#wb-text-input');
        input?.focus();
        body.querySelector('#wb-text-cancel')?.addEventListener('click', close);
        body.querySelector('#wb-text-form')?.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const val = input.value.trim();
          if (!val) return;
          const stroke = {
            id: crypto.randomUUID(),
            tool: 'text',
            color,
            size,
            start: pt,
            text: val.slice(0, 200)
          };
          strokes.push(stroke);
          markDirty();
          redraw();
          socket?.emit('whiteboard:stroke', { meetingId, stroke });
          close();
        });
      }
    });
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();

    const pt = getCoords(e);
    const color = colorInput.value;
    const size = Number(sizeInput.value || 4);

    if (activeTool === 'text') {
      openTextDialog(pt, color, size);
      return;
    }

    drawing = true;
    activePointerId = e.pointerId;
    if (typeof canvas.setPointerCapture === 'function') {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    }

    if (activeTool === 'pen' || activeTool === 'eraser') {
      draftStroke = {
        id: crypto.randomUUID(),
        tool: activeTool,
        color,
        size,
        points: [pt]
      };
    } else {
      draftStroke = {
        id: crypto.randomUUID(),
        tool: activeTool,
        color,
        size,
        start: pt,
        end: pt
      };
    }
    redraw();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drawing || !draftStroke || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    e.preventDefault();
    const pt = getCoords(e);
    if (draftStroke.points) {
      const last = draftStroke.points[draftStroke.points.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
        draftStroke.points.push(pt);
      }
    } else {
      draftStroke.end = pt;
    }
    redraw();
  });

  const finishStroke = (e) => {
    if (!drawing || !draftStroke) return;
    if (e && activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    drawing = false;
    activePointerId = null;
    strokes.push(draftStroke);
    const committed = draftStroke;
    draftStroke = null;
    markDirty();
    redraw();
    socket?.emit('whiteboard:stroke', { meetingId, stroke: committed });
  };

  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', finishStroke);

  undoBtn.addEventListener('click', () => {
    if (strokes.length === 0) return;
    strokes.pop();
    markDirty();
    redraw();
    socket?.emit('whiteboard:replace', { meetingId, strokes });
  });

  clearBtn.addEventListener('click', () => {
    if (strokes.length === 0) return;
    openModal({
      title: 'Clear whiteboard?',
      contentHtml: `
        <p class="text-secondary">This clears the drawing canvas for everyone currently in the meeting. Saved snapshots stay stored until you click Save.</p>
        <div style="display: flex; justify-content: flex-end; gap: 0.65rem; margin-top: 1.25rem;">
          <button type="button" class="btn btn-secondary" id="wb-clear-cancel">Cancel</button>
          <button type="button" class="btn btn-danger" id="wb-clear-confirm">Clear Canvas</button>
        </div>
      `,
      onMount: (body, close) => {
        body.querySelector('#wb-clear-cancel')?.addEventListener('click', close);
        body.querySelector('#wb-clear-confirm')?.addEventListener('click', () => {
          strokes = [];
          markDirty();
          redraw();
          socket?.emit('whiteboard:clear', { meetingId });
          close();
          showToast('Whiteboard cleared.', 'info');
        });
      }
    });
  });

  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
    try {
      const snapshotDataUrl = canvas.toDataURL('image/png');
      await apiRequest(`/api/meetings/${meetingId}/whiteboard`, {
        method: 'PUT',
        body: { strokes, snapshotDataUrl }
      });
      dirty = false;
      setStatus('Saved', 'success');
      showToast('Whiteboard saved to meeting workspace.', 'success');
    } catch (err) {
      showToast(err.message || 'Unable to save whiteboard.', 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save';
    }
  });

  container.querySelector('#wb-export').addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = `vyra-whiteboard-${meetingId.slice(0, 8)}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast('Whiteboard PNG exported.', 'success');
  });

  // Socket handlers (bound safely whether socket is passed at mount or attached later)
  const onRemoteStroke = ({ stroke }) => {
    if (!stroke) return;
    if (stroke.id && strokes.some((s) => s.id === stroke.id)) return;
    strokes.push(stroke);
    markDirty();
    redraw();
  };
  const onRemoteClear = () => {
    strokes = [];
    markDirty();
    redraw();
  };
  const onRemoteReplace = ({ strokes: nextStrokes }) => {
    if (!Array.isArray(nextStrokes)) return;
    strokes = nextStrokes;
    markDirty();
    redraw();
  };
  const onRequestSync = ({ requesterSocketId }) => {
    if (strokes.length > 0) {
      socket?.emit('whiteboard:sync-state', { toSocketId: requesterSocketId, strokes });
    }
  };
  const onSyncState = ({ strokes: remoteStrokes }) => {
    if (Array.isArray(remoteStrokes) && remoteStrokes.length > strokes.length) {
      strokes = remoteStrokes;
      redraw();
    }
  };

  let boundSocket = null;
  const attachSocket = (nextSocket) => {
    if (!nextSocket || boundSocket === nextSocket) return;
    if (boundSocket) {
      boundSocket.off('whiteboard:stroke', onRemoteStroke);
      boundSocket.off('whiteboard:clear', onRemoteClear);
      boundSocket.off('whiteboard:replace', onRemoteReplace);
      boundSocket.off('whiteboard:request-sync', onRequestSync);
      boundSocket.off('whiteboard:sync-state', onSyncState);
    }
    socket = nextSocket;
    boundSocket = nextSocket;
    boundSocket.on('whiteboard:stroke', onRemoteStroke);
    boundSocket.on('whiteboard:clear', onRemoteClear);
    boundSocket.on('whiteboard:replace', onRemoteReplace);
    boundSocket.on('whiteboard:request-sync', onRequestSync);
    boundSocket.on('whiteboard:sync-state', onSyncState);
    boundSocket.emit('whiteboard:request-sync', { meetingId });
  };

  if (socket) {
    attachSocket(socket);
  }

  // Initial canvas render & persisted state load
  redraw();
  apiRequest(`/api/meetings/${meetingId}/whiteboard`)
    .then((res) => {
      if (Array.isArray(res.whiteboard?.strokes_json) && res.whiteboard.strokes_json.length > 0) {
        strokes = res.whiteboard.strokes_json;
        dirty = false;
        setStatus('Loaded', 'success');
        redraw();
      } else if (!dirty) {
        setStatus('Ready');
      }
      socket?.emit('whiteboard:request-sync', { meetingId });
    })
    .catch(() => {
      setStatus('Offline mode', 'warning');
    });

  const destroy = () => {
    if (boundSocket) {
      boundSocket.off('whiteboard:stroke', onRemoteStroke);
      boundSocket.off('whiteboard:clear', onRemoteClear);
      boundSocket.off('whiteboard:replace', onRemoteReplace);
      boundSocket.off('whiteboard:request-sync', onRequestSync);
      boundSocket.off('whiteboard:sync-state', onSyncState);
      boundSocket = null;
    }
  };

  return {
    destroy,
    attachSocket,
    onOpen: () => {
      redraw();
    }
  };
}
