import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime, formatDuration } from '../core/sanitize.js';
import { getState } from '../core/store.js';
import { showToast } from '../core/toast.js';

export function renderDashboardPage({ navigate }) {
  const { profile, user } = getState();
  const displayName = profile?.display_name || user?.email?.split('@')[0] || 'Collaborator';

  return {
    title: 'Dashboard — VYRA',
    shell: 'app',
    html: `
      <header class="page-header">
        <div>
          <h1 class="page-title">Welcome back, ${escapeHtml(displayName)}</h1>
          <p class="text-secondary" style="margin-top: 0.25rem;">
            Your active rooms, scheduled sessions, and TeamFlow execution bridge.
          </p>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 0.65rem;">
          <a href="/meetings?tab=join" class="btn btn-secondary" data-link>${icon('link', 16)} Join Meeting</a>
          <a href="/meetings?tab=create" class="btn btn-primary" data-link>${icon('plus', 16)} Create Meeting</a>
        </div>
      </header>

      <section id="dashboard-content" aria-busy="true">
        <div class="card">
          <p class="text-secondary">Loading your workspace data...</p>
        </div>
      </section>
    `,
    mount: async () => {
      const container = document.getElementById('dashboard-content');
      if (!container) return;

      try {
        const [data, wtState] = await Promise.all([
          apiRequest('/api/dashboard'),
          apiRequest('/api/walkthrough/state').catch(() => null)
        ]);
        container.setAttribute('aria-busy', 'false');
        const { stats, upcomingMeetings, recentMeetings, pendingInvitations, teamflowConnection } = data;
        const wtStatus = wtState?.progress?.status || null;

        container.innerHTML = `
          ${
            wtStatus === 'not_started'
              ? `<section class="walkthrough-banner" id="dash-wt-banner" aria-label="Campus Connect AI Walkthrough">
                  <div>
                    <span class="badge badge-accent" style="margin-bottom: 0.3rem;">First-Time Practical Guide</span>
                    <h2 style="font-size: 1.05rem;">Campus Connect AI — End-to-End Practical Walkthrough</h2>
                    <p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.2rem; max-width: 68ch;">
                      Run a realistic planning meeting, record decisions, assign individual tasks, generate a meeting summary, and track progress in an isolated sample project.
                    </p>
                  </div>
                  <div style="display: flex; gap: 0.55rem; flex-wrap: wrap;">
                    <button type="button" class="btn btn-primary btn-sm" id="dash-start-wt">${icon('compass', 15)} Start Walkthrough</button>
                    <button type="button" class="btn btn-secondary btn-sm" id="dash-dismiss-wt">Exit</button>
                  </div>
                </section>`
              : ''
          }
          <div class="stats-grid">
            <article class="card stat-card">
              <span class="text-muted" style="font-size: 0.85rem;">Total Meetings</span>
              <span class="stat-value">${stats.totalMeetings}</span>
            </article>
            <article class="card stat-card">
              <span class="text-muted" style="font-size: 0.85rem;">Active &amp; Upcoming</span>
              <span class="stat-value">${stats.activeOrUpcoming}</span>
            </article>
            <article class="card stat-card">
              <span class="text-muted" style="font-size: 0.85rem;">Completed Reports</span>
              <span class="stat-value">${stats.completedMeetings}</span>
            </article>
            <article class="card stat-card">
              <span class="text-muted" style="font-size: 0.85rem;">Action Items Tracked</span>
              <span class="stat-value">${stats.actionItemsTracked}</span>
            </article>
          </div>

          <div class="dashboard-grid">
            <div style="display: flex; flex-direction: column; gap: 1.5rem;">
              <section class="card" aria-labelledby="upcoming-heading">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
                  <h2 id="upcoming-heading" style="font-size: 1.15rem;">Upcoming &amp; Live Meetings</h2>
                  <a href="/meetings?tab=schedule" class="btn btn-ghost btn-sm" data-link>Schedule</a>
                </div>
                ${
                  upcomingMeetings.length === 0
                    ? `<div class="empty-state">
                        ${icon('calendar', 26)}
                        <strong>No active or scheduled meetings</strong>
                        <p class="text-secondary" style="font-size: 0.9rem;">Start an instant room or schedule an upcoming collaboration session.</p>
                        <a href="/meetings?tab=create" class="btn btn-primary btn-sm" data-link>Create Meeting</a>
                      </div>`
                    : `<ul class="meeting-list">
                        ${upcomingMeetings
                          .map(
                            (m) => `
                              <li class="meeting-row">
                                <div style="min-width: 0;">
                                  <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                                    <strong>${escapeHtml(m.title)}</strong>
                                    <span class="badge ${m.status === 'active' ? 'badge-success' : 'badge-accent'}">${escapeHtml(m.status)}</span>
                                    <span class="badge mono">${escapeHtml(m.meeting_code)}</span>
                                  </div>
                                  <div class="text-muted" style="font-size: 0.84rem; margin-top: 0.25rem;">
                                    ${escapeHtml(formatDateTime(m.scheduled_for || m.created_at))}
                                  </div>
                                </div>
                                <a href="/room/${escapeHtml(m.id)}" class="btn btn-primary btn-sm" data-link>
                                  ${m.status === 'active' ? 'Enter Room' : 'Open Lobby'}
                                </a>
                              </li>
                            `
                          )
                          .join('')}
                      </ul>`
                }
              </section>

              <section class="card" aria-labelledby="recent-heading">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem;">
                  <h2 id="recent-heading" style="font-size: 1.15rem;">Recent Completed Meetings</h2>
                  <a href="/history" class="btn btn-ghost btn-sm" data-link>View all</a>
                </div>
                ${
                  recentMeetings.length === 0
                    ? `<div class="empty-state">
                        ${icon('history', 26)}
                        <strong>No completed meetings yet</strong>
                        <p class="text-secondary" style="font-size: 0.9rem;">Completed rooms automatically archive summaries, decisions, shared files, and whiteboard snapshots.</p>
                      </div>`
                    : `<ul class="meeting-list">
                        ${recentMeetings
                          .map(
                            (m) => `
                              <li class="meeting-row">
                                <div>
                                  <strong>${escapeHtml(m.title)}</strong>
                                  <div class="text-muted" style="font-size: 0.84rem; margin-top: 0.25rem;">
                                    ${escapeHtml(formatDateTime(m.ended_at || m.updated_at))} · Duration ${escapeHtml(formatDuration(m.duration_seconds))}
                                  </div>
                                </div>
                                <a href="/reports/${escapeHtml(m.id)}" class="btn btn-secondary btn-sm" data-link>View Report</a>
                              </li>
                            `
                          )
                          .join('')}
                      </ul>`
                }
              </section>
            </div>

            <aside style="display: flex; flex-direction: column; gap: 1.25rem;">
              <section class="card" aria-labelledby="actions-heading">
                <h2 id="actions-heading" style="font-size: 1.1rem; margin-bottom: 0.9rem;">Workspace Actions</h2>
                <div class="quick-actions-grid">
                  <a href="/meetings?tab=create" class="btn btn-primary" data-link>${icon('video', 16)} Create Instant Meeting</a>
                  <a href="/meetings?tab=schedule" class="btn btn-secondary" data-link>${icon('calendar', 16)} Schedule Meeting</a>
                  <a href="/meetings?tab=join" class="btn btn-secondary" data-link>${icon('link', 16)} Join by Code or Link</a>
                  <a href="/projects" class="btn btn-secondary" data-link>${icon('folder', 16)} Projects &amp; Tasks</a>
                  <a href="/walkthrough" class="btn btn-secondary" data-link>${icon('compass', 16)} ${wtStatus === 'completed' ? 'Restart Campus Connect AI' : wtStatus === 'in_progress' ? 'Resume Campus Connect AI' : 'Campus Connect AI Walkthrough'}</a>
                  <a href="/history" class="btn btn-secondary" data-link>${icon('history', 16)} View Meeting History</a>
                  <a href="/teamflow" class="btn btn-secondary" data-link>${icon('layers', 16)} ${teamflowConnection?.status === 'connected' ? 'Manage TeamFlow AI' : 'Connect TeamFlow AI'}</a>
                </div>
              </section>

              <section class="card" aria-labelledby="tf-status-heading">
                <h2 id="tf-status-heading" style="font-size: 1.1rem; margin-bottom: 0.65rem;">TeamFlow AI Bridge</h2>
                ${
                  teamflowConnection?.status === 'connected'
                    ? `<p class="text-secondary" style="font-size: 0.9rem;">
                        Connected as <strong>${escapeHtml(teamflowConnection.teamflow_user_email || teamflowConnection.teamflow_user_name || 'Authorized user')}</strong>.
                      </p>
                      <div style="margin-top: 0.85rem;">
                        <a href="/teamflow" class="btn btn-secondary btn-sm" data-link>View Connected Projects</a>
                      </div>`
                    : `<p class="text-secondary" style="font-size: 0.9rem;">
                        Connect your TeamFlow AI account to push reviewed meeting action items directly into active projects.
                      </p>
                      <div style="margin-top: 0.85rem;">
                        <a href="/teamflow" class="btn btn-primary btn-sm" data-link>Connect TeamFlow AI</a>
                      </div>`
                }
              </section>

              ${
                pendingInvitations.length > 0
                  ? `<section class="card" aria-labelledby="invites-heading">
                      <h2 id="invites-heading" style="font-size: 1.1rem; margin-bottom: 0.75rem;">Pending Invitations</h2>
                      <ul class="meeting-list">
                        ${pendingInvitations
                          .map((inv) =>
                            inv.meetings
                              ? `<li class="meeting-row">
                                  <div>
                                    <strong>${escapeHtml(inv.meetings.title)}</strong>
                                    <div class="text-muted mono" style="font-size: 0.8rem;">${escapeHtml(inv.meetings.meeting_code)}</div>
                                  </div>
                                  <a href="/meetings?code=${encodeURIComponent(inv.meetings.meeting_code)}" class="btn btn-primary btn-sm" data-link>Join</a>
                                </li>`
                              : ''
                          )
                          .join('')}
                      </ul>
                    </section>`
                  : ''
              }
            </aside>
          </div>
        `;

        document.getElementById('dash-start-wt')?.addEventListener('click', async (ev) => {
          ev.currentTarget.disabled = true;
          try {
            await apiRequest('/api/walkthrough/start', { method: 'POST', body: { restart: false } });
            navigate('/walkthrough');
          } catch (err) {
            showToast(err.message, 'error');
            ev.currentTarget.disabled = false;
          }
        });

        document.getElementById('dash-dismiss-wt')?.addEventListener('click', async () => {
          await apiRequest('/api/walkthrough/dismiss', { method: 'POST' }).catch(() => {});
          document.getElementById('dash-wt-banner')?.remove();
        });
      } catch (err) {
        container.setAttribute('aria-busy', 'false');
        container.innerHTML = `
          <div class="alert-banner is-error" role="alert">
            <span>Unable to load dashboard: ${escapeHtml(err.message)}</span>
          </div>
        `;
      }
    }
  };
}
