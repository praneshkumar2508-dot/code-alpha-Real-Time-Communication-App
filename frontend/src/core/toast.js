import { escapeHtml } from './sanitize.js';

export function announce(message, assertive = false) {
  const target = document.getElementById(assertive ? 'live-alert' : 'live-polite');
  if (!target) return;
  target.textContent = '';
  requestAnimationFrame(() => {
    target.textContent = message;
  });
}

export function showToast(message, variant = 'info', durationMs = 4200) {
  const region = document.getElementById('toast-region');
  if (!region) return;

  const item = document.createElement('div');
  item.className = `toast-item is-${variant}`;
  item.setAttribute('role', variant === 'error' ? 'alert' : 'status');

  const icon = variant === 'success' ? '✓' : variant === 'error' ? '!' : variant === 'warning' ? '!' : 'i';
  const badgeClass =
    variant === 'error'
      ? 'danger'
      : variant === 'success'
        ? 'success'
        : variant === 'warning'
          ? 'warning'
          : 'accent';
  item.innerHTML = `<span class="badge badge-${badgeClass}" aria-hidden="true">${icon}</span><span>${escapeHtml(message)}</span>`;

  region.appendChild(item);
  announce(message, variant === 'error');

  setTimeout(() => {
    item.remove();
  }, durationMs);
}
