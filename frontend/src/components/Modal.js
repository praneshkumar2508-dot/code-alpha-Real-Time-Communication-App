let fallbackBound = false;

function bindClosedByFallback(dialog) {
  if (fallbackBound || 'closedBy' in HTMLDialogElement.prototype) return;
  fallbackBound = true;
  const outside = (e) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => {
    pressedOutside = outside(e);
  });
  dialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && outside(e) && dialog.getAttribute('closedby') === 'any') {
      dialog.close('');
    }
  });
}

export function openModal({ title, contentHtml, onMount, onClose }) {
  const dialog = document.getElementById('vyra-modal');
  const titleEl = document.getElementById('vyra-modal-title');
  const bodyEl = document.getElementById('vyra-modal-body');
  const closeBtn = document.getElementById('vyra-modal-close');

  if (!dialog || !titleEl || !bodyEl || !closeBtn) return;
  bindClosedByFallback(dialog);

  titleEl.textContent = title;
  bodyEl.innerHTML = contentHtml;

  const handleClose = () => {
    const result = dialog.returnValue;
    dialog.returnValue = '';
    dialog.removeEventListener('close', handleClose);
    if (typeof onClose === 'function') onClose(result);
  };

  dialog.addEventListener('close', handleClose);
  closeBtn.onclick = () => dialog.close('');

  if (!dialog.open) {
    dialog.showModal();
  }

  if (typeof onMount === 'function') {
    onMount(bodyEl, () => dialog.close(''));
  }
}

export function closeModal() {
  const dialog = document.getElementById('vyra-modal');
  if (dialog?.open) {
    dialog.close('');
  }
}
