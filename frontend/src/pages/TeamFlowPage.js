import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime } from '../core/sanitize.js';
import { showToast } from '../core/toast.js';

export function renderTeamFlowPage() {
  return {
    title: 'TeamFlow AI Integration — VYRA',
    shell: 'app',
    html: `
      <header class="page-header">
        <div>
          <h1 class="page-title">Connected TeamFlow AI Projects</h1>
          <p class="text-secondary" style="margin-top: 0.25rem;">
            Authorize your TeamFlow AI account to fetch accessible projects, map squad members, and create tasks from confirmed meeting intelligence.
          </p>
        </div>
      </header>

      <div id="teamflow-content" aria-busy="true">
        <div class="card"><p class="text-secondary">Checking TeamFlow AI connection...</p></div>
      </div>
    `,
    mount: async () => {
      const container = document.getElementById('teamflow-content');

      async function loadTeamFlow() {
        try {
          const statusRes = await apiRequest('/api/teamflow/status');
          const conn = statusRes.connection;
          let projects = [];
          let projectsError = null;

          if (conn && conn.status === 'connected') {
            try {
              const projRes = await apiRequest('/api/teamflow/projects');
              projects = projRes.projects || [];
            } catch (err) {
              projectsError = err.message;
            }
          }

          container.setAttribute('aria-busy', 'false');
          container.innerHTML = `
            <div class="profile-grid">
              <section class="card" aria-labelledby="tf-auth-heading">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; margin-bottom: 1rem;">
                  <h2 id="tf-auth-heading" style="font-size: 1.15rem;">TeamFlow AI Connection</h2>
                  <span class="badge ${conn?.status === 'connected' ? 'badge-success' : conn?.status === 'expired' ? 'badge-danger' : 'badge-warning'}">
                    ${escapeHtml(conn?.status || 'disconnected')}
                  </span>
                </div>

                ${
                  conn?.status === 'connected'
                    ? `<div class="form-stack">
                        <div class="arch-node">
                          <div>
                            <strong>${escapeHtml(conn.teamflow_user_name || conn.teamflow_user_email)}</strong>
                            <div class="text-muted" style="font-size: 0.84rem;">${escapeHtml(conn.teamflow_user_email || '')}</div>
                            <div class="text-muted mono" style="font-size: 0.8rem;">${escapeHtml(conn.teamflow_base_url)}</div>
                          </div>
                          <span class="badge badge-accent">AES-256 Encrypted</span>
                        </div>
                        <p class="text-muted" style="font-size: 0.85rem;">Last synced: ${escapeHtml(formatDateTime(conn.updated_at))}</p>
                        <button type="button" class="btn btn-danger btn-sm" id="tf-disconnect-btn">Disconnect TeamFlow AI</button>
                      </div>`
                    : `<div id="tf-connect-feedback" aria-live="polite" style="margin-bottom: 0.75rem;"></div>
                       <form id="tf-connect-form" class="form-stack">
                         <div class="field">
                           <label for="tf-base-url">TeamFlow AI Backend URL</label>
                           <input
                             type="url"
                             id="tf-base-url"
                             placeholder="https://your-teamflow-backend.onrender.com"
                             value="${escapeHtml(
                               conn?.teamflow_base_url ||
                                 statusRes.defaultBaseUrl ||
                                 (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
                                   ? 'http://127.0.0.1:8000'
                                   : '')
                             )}"
                             required
                           >
                         </div>
                         <div class="field">
                           <label for="tf-email">TeamFlow AI Email</label>
                           <input type="email" id="tf-email" autocomplete="username" spellcheck="false" required>
                         </div>
                         <div class="field">
                           <label for="tf-password">TeamFlow AI Password</label>
                           <span class="field-hint">Used once to mint a TeamFlow session JWT. Your password is never stored.</span>
                           <input type="password" id="tf-password" autocomplete="current-password" required>
                         </div>
                         <button type="submit" class="btn btn-primary" id="tf-connect-btn">${icon('layers', 16)} Connect TeamFlow AI</button>
                       </form>`
                }
              </section>

              <section class="card" aria-labelledby="tf-projects-heading">
                <h2 id="tf-projects-heading" style="font-size: 1.15rem; margin-bottom: 1rem;">Accessible Projects (${projects.length})</h2>
                ${
                  projectsError
                    ? `<div class="alert-banner is-error" role="alert">
                        <div>
                          <strong>Unable to load TeamFlow projects</strong>
                          <p style="margin-top: 0.25rem;">${escapeHtml(projectsError)}</p>
                        </div>
                      </div>`
                    : !conn || conn.status !== 'connected'
                      ? `<div class="empty-state">
                          ${icon('layers', 24)}
                          <strong>Not connected</strong>
                          <p class="text-secondary" style="font-size: 0.9rem;">Authorize your TeamFlow AI account on the left to inspect accessible projects.</p>
                        </div>`
                      : projects.length === 0
                        ? `<p class="text-muted">No active non-sandbox projects found for this TeamFlow AI account.</p>`
                        : `<ul class="meeting-list">
                            ${projects
                              .map(
                                (p) => `
                                  <li class="meeting-row">
                                    <div>
                                      <div style="display: flex; align-items: center; gap: 0.45rem;">
                                        <span class="badge badge-accent mono">${escapeHtml(p.key)}</span>
                                        <strong>${escapeHtml(p.name)}</strong>
                                      </div>
                                      <div class="text-muted" style="font-size: 0.83rem; margin-top: 0.25rem;">
                                        Status: ${escapeHtml(p.status)} · Tasks: ${Number(p.completed_task_count || 0)}/${Number(p.task_count || 0)} completed
                                      </div>
                                    </div>
                                    <span class="badge">${escapeHtml(p.priority || 'MEDIUM')}</span>
                                  </li>
                                `
                              )
                              .join('')}
                          </ul>`
                }
              </section>
            </div>
          `;

          document.getElementById('tf-connect-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = document.getElementById('tf-connect-btn');
            const fb = document.getElementById('tf-connect-feedback');
            btn.disabled = true;
            btn.textContent = 'Authorizing...';
            fb.innerHTML = '';

            try {
              await apiRequest('/api/teamflow/connect', {
                method: 'POST',
                body: {
                  baseUrl: document.getElementById('tf-base-url').value.trim(),
                  email: document.getElementById('tf-email').value.trim(),
                  password: document.getElementById('tf-password').value
                }
              });
              showToast('Connected to TeamFlow AI.', 'success');
              await loadTeamFlow();
            } catch (err) {
              fb.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
              btn.disabled = false;
              btn.innerHTML = `${icon('layers', 16)} Connect TeamFlow AI`;
            }
          });

          document.getElementById('tf-disconnect-btn')?.addEventListener('click', async () => {
            await apiRequest('/api/teamflow/disconnect', { method: 'DELETE' });
            showToast('Disconnected TeamFlow AI.', 'info');
            await loadTeamFlow();
          });
        } catch (err) {
          container.setAttribute('aria-busy', 'false');
          container.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        }
      }

      await loadTeamFlow();
    }
  };
}
