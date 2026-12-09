import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime, formatDuration } from '../core/sanitize.js';

export function renderHistoryPage() {
  return {
    title: 'Meeting History — VYRA',
    shell: 'app',
    html: `
      <header class="page-header">
        <div>
          <h1 class="page-title">Meeting History &amp; Memory</h1>
          <p class="text-secondary" style="margin-top: 0.25rem;">
            Search archived meetings, summaries, decisions, shared files, whiteboard snapshots, and TeamFlow task references.
          </p>
        </div>
      </header>

      <section class="card" style="margin-bottom: 1.25rem;">
        <search>
          <form id="history-search-form" style="display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: flex-end;">
            <div class="field" style="flex: 1; min-width: 240px;">
              <label for="history-q">Search meetings, decisions, participants, or codes</label>
              <input type="search" id="history-q" name="q" placeholder="Search by title, decision, or meeting code...">
            </div>
            <div class="field" style="min-width: 170px;">
              <label for="history-status">Status</label>
              <select id="history-status" name="status">
                <option value="">All statuses</option>
                <option value="ended">Completed</option>
                <option value="active">Active</option>
                <option value="scheduled">Scheduled</option>
              </select>
            </div>
            <button type="submit" class="btn btn-primary">${icon('search', 16)} Search</button>
          </form>
        </search>
      </section>

      <section id="history-list-container" aria-busy="true">
        <div class="card"><p class="text-secondary">Loading meeting history...</p></div>
      </section>
    `,
    mount: async () => {
      const container = document.getElementById('history-list-container');
      const form = document.getElementById('history-search-form');
      const qInput = document.getElementById('history-q');
      const statusSelect = document.getElementById('history-status');

      async function fetchHistory() {
        container.setAttribute('aria-busy', 'true');
        const params = new URLSearchParams();
        if (qInput.value.trim()) params.set('q', qInput.value.trim());
        if (statusSelect.value) params.set('status', statusSelect.value);

        try {
          const { meetings } = await apiRequest(`/api/history?${params.toString()}`);
          container.setAttribute('aria-busy', 'false');

          if (!meetings || meetings.length === 0) {
            container.innerHTML = `
              <div class="empty-state">
                ${icon('history', 28)}
                <strong>No matching meetings found</strong>
                <p class="text-secondary" style="font-size: 0.9rem;">Try adjusting your search query or host a new meeting.</p>
                <a href="/meetings?tab=create" class="btn btn-primary btn-sm" data-link>Create Meeting</a>
              </div>
            `;
            return;
          }

          container.innerHTML = `
            <ul class="meeting-list">
              ${meetings
                .map(
                  (m) => `
                    <li class="card">
                      <div style="display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 1rem;">
                        <div style="min-width: 0; flex: 1;">
                          <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                            <h2 style="font-size: 1.12rem;">${escapeHtml(m.title)}</h2>
                            <span class="badge ${m.status === 'ended' ? 'badge-success' : m.status === 'active' ? 'badge-accent' : ''}">${escapeHtml(m.status)}</span>
                            <span class="badge mono">${escapeHtml(m.meeting_code)}</span>
                            ${m.teamflow_project_name ? `<span class="badge badge-accent">TeamFlow: ${escapeHtml(m.teamflow_project_name)}</span>` : ''}
                          </div>
                          <div class="text-muted" style="font-size: 0.84rem; margin-top: 0.3rem;">
                            ${escapeHtml(formatDateTime(m.ended_at || m.started_at || m.created_at))}
                            · Duration: ${escapeHtml(formatDuration(m.duration_seconds))}
                            · Participants: ${m.participant_names.length}
                          </div>
                          ${
                            m.summary_text
                              ? `<p class="text-secondary" style="margin-top: 0.6rem; font-size: 0.92rem;">${escapeHtml(m.summary_text)}</p>`
                              : ''
                          }
                          <div style="display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: 0.75rem;">
                            <span class="badge">${m.decisions_count} Decisions</span>
                            <span class="badge">${m.action_items_count} Action Items</span>
                            <span class="badge">${m.files_count} Files</span>
                            <span class="badge">${m.has_whiteboard_snapshot ? 'Whiteboard Saved' : 'No Snapshot'}</span>
                            <span class="badge">${m.teamflow_tasks_count} TeamFlow Tasks</span>
                          </div>
                        </div>

                        <div style="display: flex; flex-direction: column; gap: 0.5rem;">
                          <a href="/reports/${escapeHtml(m.id)}" class="btn btn-primary btn-sm" data-link>Open Report</a>
                          ${
                            m.status !== 'ended'
                              ? `<a href="/room/${escapeHtml(m.id)}" class="btn btn-secondary btn-sm" data-link>Enter Room</a>`
                              : ''
                          }
                        </div>
                      </div>
                    </li>
                  `
                )
                .join('')}
            </ul>
          `;
        } catch (err) {
          container.setAttribute('aria-busy', 'false');
          container.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        }
      }

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        fetchHistory();
      });

      await fetchHistory();
    }
  };
}
