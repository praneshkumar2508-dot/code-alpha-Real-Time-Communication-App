import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime, formatDuration } from '../core/sanitize.js';
import { showToast } from '../core/toast.js';

export function renderReportPage({ params }) {
  const meetingId = params.id;

  return {
    title: 'Meeting Intelligence Report — VYRA',
    shell: 'app',
    html: `
      <header class="page-header">
        <div>
          <h1 class="page-title" id="report-title">Meeting Intelligence Report</h1>
          <p class="text-secondary" id="report-subtitle">Loading meeting workspace report...</p>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 0.6rem;">
          <button type="button" class="btn btn-primary" id="btn-generate-report">${icon('sparkles', 16)} Generate AI Report</button>
          <a href="/history" class="btn btn-secondary" data-link>${icon('history', 16)} History</a>
        </div>
      </header>

      <div id="report-content" aria-busy="true">
        <div class="card"><p class="text-secondary">Loading report details...</p></div>
      </div>
    `,
    mount: async () => {
      const container = document.getElementById('report-content');
      const titleEl = document.getElementById('report-title');
      const subtitleEl = document.getElementById('report-subtitle');
      const genBtn = document.getElementById('btn-generate-report');

      let reportState = null;

      async function loadReport() {
        try {
          const [intel, filesRes, wbRes] = await Promise.all([
            apiRequest(`/api/meetings/${meetingId}/intelligence`),
            apiRequest(`/api/meetings/${meetingId}/files`),
            apiRequest(`/api/meetings/${meetingId}/whiteboard`)
          ]);
          reportState = { ...intel, files: filesRes.files || [], whiteboard: wbRes };
          renderReport();
        } catch (err) {
          container.setAttribute('aria-busy', 'false');
          container.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        }
      }

      function renderReport() {
        container.setAttribute('aria-busy', 'false');
        const { meeting, summary, decisions, actionItems, transcripts, notes, participants, externalTasks, files, whiteboard } =
          reportState;

        titleEl.textContent = `${meeting.title} — Intelligence Report`;
        subtitleEl.textContent = `${formatDateTime(meeting.started_at || meeting.created_at)} · Duration ${formatDuration(meeting.duration_seconds)} · Code ${meeting.meeting_code}`;

        container.innerHTML = `
          <div class="form-stack" style="gap: 1.5rem;">
            <!-- Summary -->
            <section class="card" aria-labelledby="summary-heading">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap;">
                <h2 id="summary-heading" style="font-size: 1.2rem;">Executive Summary</h2>
                ${summary?.model_used ? `<span class="badge badge-accent">Model: ${escapeHtml(summary.model_used)}</span>` : ''}
              </div>
              ${
                summary
                  ? `<p style="margin-top: 0.75rem; font-size: 0.98rem;">${escapeHtml(summary.summary_text)}</p>
                     ${
                       Array.isArray(summary.key_points) && summary.key_points.length > 0
                         ? `<h3 style="font-size: 0.98rem; margin-top: 1.1rem;">Key Discussion Points</h3>
                            <ul style="margin-top: 0.5rem; display: grid; gap: 0.4rem; padding-inline-start: 1.15rem; list-style: disc;">
                              ${summary.key_points.map((pt) => `<li class="text-secondary">${escapeHtml(pt)}</li>`).join('')}
                            </ul>`
                         : ''
                     }`
                  : `<div class="empty-state" style="margin-top: 0.9rem;">
                      ${icon('sparkles', 24)}
                      <strong>No AI summary generated yet</strong>
                      <p class="text-secondary" style="font-size: 0.9rem;">Click "Generate AI Report" to synthesize the transcript, notes, and chat into a structured summary.</p>
                    </div>`
              }
            </section>

            <!-- Decisions -->
            <section class="card" aria-labelledby="decisions-heading">
              <h2 id="decisions-heading" style="font-size: 1.2rem; margin-bottom: 0.85rem;">Decisions (${decisions.length})</h2>
              ${
                decisions.length === 0
                  ? `<p class="text-muted">No decisions captured yet.</p>`
                  : `<ul class="meeting-list">
                      ${decisions
                        .map(
                          (d) => {
                            const isConfirmed = String(d.status || '').toLowerCase() === 'confirmed';
                            return `
                            <li class="meeting-row">
                              <div>
                                <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                                  <strong>${escapeHtml(d.title)}</strong>
                                  <span class="badge ${isConfirmed ? 'badge-success' : 'badge-warning'}">${escapeHtml(d.status)}</span>
                                </div>
                                ${d.description ? `<p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.25rem;">${escapeHtml(d.description)}</p>` : ''}
                                ${d.rationale ? `<p class="text-secondary" style="font-size: 0.86rem; margin-top: 0.25rem;"><strong>Reason:</strong> ${escapeHtml(d.rationale)}</p>` : ''}
                                ${
                                  d.responsible_person || d.decided_by || d.decision_date
                                    ? `<div class="text-muted" style="font-size: 0.78rem; margin-top: 0.25rem;">
                                        Responsible: ${escapeHtml(d.responsible_person || d.decided_by || 'Team')}${d.decision_date ? ` · Date: ${escapeHtml(d.decision_date)}` : ''}
                                      </div>`
                                    : ''
                                }
                              </div>
                              ${
                                !isConfirmed
                                  ? `<button type="button" class="btn btn-secondary btn-sm" data-confirm-decision="${escapeHtml(d.id)}">Confirm Decision</button>`
                                  : ''
                              }
                            </li>
                          `;
                          }
                        )
                        .join('')}
                    </ul>`
              }
            </section>

            <!-- Action Items (Human-in-the-loop Review Gate) -->
            <section class="card" aria-labelledby="actions-heading">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.9rem;">
                <div>
                  <h2 id="actions-heading" style="font-size: 1.2rem;">Suggested Action Items (${actionItems.length})</h2>
                  <p class="text-muted" style="font-size: 0.86rem;">AI-suggested tasks remain drafts until you edit, approve, and confirm creation in TeamFlow AI.</p>
                </div>
              </div>

              ${
                actionItems.length === 0
                  ? `<p class="text-muted">No action items suggested yet.</p>`
                  : `<div class="form-stack" style="gap: 0.9rem;">
                      ${actionItems
                        .map(
                          (item) => `
                            <form class="card card-muted" data-action-form="${escapeHtml(item.id)}">
                              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.75rem;">
                                <span class="badge ${
                                  item.status === 'pushed'
                                    ? 'badge-success'
                                    : item.status === 'approved'
                                      ? 'badge-accent'
                                      : item.status === 'dismissed'
                                        ? 'badge-danger'
                                        : 'badge-warning'
                                }">${escapeHtml(item.status)}</span>
                                <div style="display: flex; gap: 0.45rem; flex-wrap: wrap;">
                                  ${
                                    item.status !== 'pushed'
                                      ? `<button type="submit" class="btn btn-secondary btn-sm">Save Edits</button>
                                         <button type="button" class="btn btn-primary btn-sm" data-approve-item="${escapeHtml(item.id)}">Approve</button>
                                         <button type="button" class="btn btn-ghost btn-sm" data-dismiss-item="${escapeHtml(item.id)}">Dismiss</button>`
                                      : `<span class="badge badge-success">Synced to TeamFlow AI</span>`
                                  }
                                </div>
                              </div>
                              <div class="profile-grid" style="gap: 0.85rem;">
                                <div class="field">
                                  <label>Task title</label>
                                  <input type="text" name="title" value="${escapeHtml(item.title)}" ${item.status === 'pushed' ? 'disabled' : ''} required>
                                </div>
                                <div class="field">
                                  <label>Suggested owner</label>
                                  <input type="text" name="suggested_owner" value="${escapeHtml(item.suggested_owner || '')}" ${item.status === 'pushed' ? 'disabled' : ''}>
                                </div>
                                <div class="field">
                                  <label>Suggested deadline</label>
                                  <input type="date" name="suggested_deadline" value="${escapeHtml(item.suggested_deadline || '')}" ${item.status === 'pushed' ? 'disabled' : ''}>
                                </div>
                                <div class="field">
                                  <label>Priority</label>
                                  <select name="priority" ${item.status === 'pushed' ? 'disabled' : ''}>
                                    ${['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
                                      .map((p) => `<option value="${p}" ${item.priority === p ? 'selected' : ''}>${p}</option>`)
                                      .join('')}
                                  </select>
                                </div>
                              </div>
                              <div class="field" style="margin-top: 0.75rem;">
                                <label>Description</label>
                                <textarea name="description" style="min-block-size: 64px;" ${item.status === 'pushed' ? 'disabled' : ''}>${escapeHtml(item.description || '')}</textarea>
                              </div>
                            </form>
                          `
                        )
                        .join('')}
                    </div>`
              }
            </section>

            <!-- TeamFlow Bridge Container -->
            <section class="card" id="teamflow-bridge-panel" aria-labelledby="tf-bridge-heading">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap;">
                <div>
                  <h2 id="tf-bridge-heading" style="font-size: 1.2rem;">TeamFlow AI Execution Bridge</h2>
                  <p class="text-secondary" style="margin-top: 0.25rem; font-size: 0.9rem;">
                    Select a TeamFlow project, assign project members to approved action items, and confirm task creation.
                  </p>
                </div>
                <div style="display: flex; gap: 0.5rem;">
                  <button type="button" class="btn btn-secondary btn-sm" id="btn-sync-tf-tasks" ${externalTasks.length ? '' : 'hidden'}>Refresh Task Status</button>
                  <a href="/teamflow" class="btn btn-ghost btn-sm" data-link>Manage Connection</a>
                </div>
              </div>
              <div id="tf-bridge-body" style="margin-top: 1rem;">
                <p class="text-muted">Checking TeamFlow AI integration...</p>
              </div>
              ${
                externalTasks.length > 0
                  ? `<h3 style="font-size: 1rem; margin-top: 1.25rem;">Created TeamFlow Tasks (${externalTasks.length})</h3>
                     <ul class="meeting-list" style="margin-top: 0.6rem;">
                      ${externalTasks
                        .map(
                          (t) => `<li class="meeting-row">
                            <div>
                              <strong>${escapeHtml(t.teamflow_task_title)}</strong>
                              <div class="text-muted" style="font-size: 0.82rem;">Project: ${escapeHtml(t.teamflow_project_name || t.teamflow_project_id)} · Task #${escapeHtml(t.teamflow_task_id)}</div>
                            </div>
                            <div style="display: flex; align-items: center; gap: 0.5rem;">
                              <span class="badge badge-success">${escapeHtml(t.teamflow_task_status)}</span>
                              ${t.teamflow_task_url ? `<a href="${escapeHtml(t.teamflow_task_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open in TeamFlow</a>` : ''}
                            </div>
                          </li>`
                        )
                        .join('')}
                    </ul>`
                  : ''
              }
            </section>

            <!-- Workspace Artifacts: Participants, Files, Whiteboard, Transcript -->
            <div class="profile-grid">
              <section class="card">
                <h2 style="font-size: 1.1rem; margin-bottom: 0.75rem;">Participants (${participants.length}) &amp; Shared Files (${files.length})</h2>
                <p class="text-muted" style="font-size: 0.86rem;">
                  ${participants.map((p) => escapeHtml(p.display_name)).join(', ') || 'No participants recorded'}
                </p>
                ${
                  files.length > 0
                    ? `<ul class="meeting-list" style="margin-top: 0.85rem;">
                        ${files
                          .map(
                            (f) => `<li class="meeting-row" style="padding: 0.6rem 0.8rem;">
                              <span>${escapeHtml(f.file_name)}</span>
                              <button type="button" class="btn btn-secondary btn-sm" data-dl-file="${escapeHtml(f.id)}">Download</button>
                            </li>`
                          )
                          .join('')}
                      </ul>`
                    : `<p class="text-muted" style="margin-top: 0.6rem; font-size: 0.86rem;">No shared files.</p>`
                }
              </section>

              <section class="card">
                <h2 style="font-size: 1.1rem; margin-bottom: 0.75rem;">Whiteboard Snapshot</h2>
                ${
                  whiteboard.snapshotUrl
                    ? `<img src="${escapeHtml(whiteboard.snapshotUrl)}" alt="Saved whiteboard snapshot" style="width: 100%; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">`
                    : `<p class="text-muted" style="font-size: 0.86rem;">No saved whiteboard snapshot for this session (${whiteboard.whiteboard?.strokes_json?.length || 0} strokes).</p>`
                }
              </section>
            </div>

            <section class="card">
              <h2 style="font-size: 1.1rem; margin-bottom: 0.75rem;">Transcript (${transcripts.length}) &amp; Notes (${notes.length})</h2>
              ${
                transcripts.length === 0 && notes.length === 0
                  ? `<p class="text-muted" style="font-size: 0.88rem;">No transcript segments or notes saved.</p>`
                  : `<ul class="meeting-list">
                      ${transcripts
                        .map(
                          (t) => `<li class="meeting-row" style="padding: 0.65rem 0.85rem;">
                            <div>
                              <strong>${escapeHtml(t.speaker_name)}</strong>: ${escapeHtml(t.text)}
                              ${
                                t.translated_text && t.target_lang
                                  ? `<div class="text-muted" style="font-size: 0.82rem; margin-top: 0.2rem;">Translated (${escapeHtml(t.target_lang.toUpperCase())}): ${escapeHtml(t.translated_text)}</div>`
                                  : ''
                              }
                            </div>
                            ${t.is_bookmarked ? '<span class="badge badge-warning">Bookmark</span>' : ''}
                          </li>`
                        )
                        .join('')}
                      ${notes
                        .map(
                          (n) => `<li class="meeting-row" style="padding: 0.65rem 0.85rem;">
                            <div><strong>Note (${escapeHtml(n.author_name)})</strong>: ${escapeHtml(n.content)}</div>
                            ${n.is_bookmark ? '<span class="badge badge-warning">Bookmark</span>' : ''}
                          </li>`
                        )
                        .join('')}
                    </ul>`
              }
            </section>
          </div>
        `;

        // Bind report interactions
        container.querySelectorAll('[data-confirm-decision]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await apiRequest(`/api/meetings/${meetingId}/decisions/${btn.dataset.confirmDecision}`, {
              method: 'PATCH',
              body: { status: 'confirmed' }
            });
            showToast('Decision confirmed.', 'success');
            await loadReport();
          });
        });

        container.querySelectorAll('[data-action-form]').forEach((form) => {
          const itemId = form.dataset.actionForm;
          const collectForm = () => ({
            title: form.querySelector('[name="title"]').value.trim(),
            suggested_owner: form.querySelector('[name="suggested_owner"]').value.trim(),
            suggested_deadline: form.querySelector('[name="suggested_deadline"]').value || null,
            priority: form.querySelector('[name="priority"]').value,
            description: form.querySelector('[name="description"]').value.trim()
          });

          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              await apiRequest(`/api/meetings/${meetingId}/action-items/${itemId}`, {
                method: 'PATCH',
                body: collectForm()
              });
              showToast('Action item updated.', 'success');
              await loadReport();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });

          form.querySelector(`[data-approve-item="${itemId}"]`)?.addEventListener('click', async () => {
            try {
              await apiRequest(`/api/meetings/${meetingId}/action-items/${itemId}`, {
                method: 'PATCH',
                body: { ...collectForm(), status: 'approved' }
              });
              showToast('Action item approved for TeamFlow sync.', 'success');
              await loadReport();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });

          form.querySelector(`[data-dismiss-item="${itemId}"]`)?.addEventListener('click', async () => {
            try {
              await apiRequest(`/api/meetings/${meetingId}/action-items/${itemId}`, {
                method: 'PATCH',
                body: { status: 'dismissed' }
              });
              showToast('Action item dismissed.', 'info');
              await loadReport();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        container.querySelectorAll('[data-dl-file]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const { downloadUrl } = await apiRequest(`/api/meetings/${meetingId}/files/${btn.dataset.dlFile}/download`);
            window.open(downloadUrl, '_blank', 'noopener,noreferrer');
          });
        });

        mountTeamFlowBridge();
      }

      async function mountTeamFlowBridge() {
        const bridgeBody = document.getElementById('tf-bridge-body');
        if (!bridgeBody) return;

        document.getElementById('btn-sync-tf-tasks')?.addEventListener('click', async () => {
          try {
            await apiRequest(`/api/teamflow/meetings/${meetingId}/tasks/sync`);
            showToast('Synchronized task statuses from TeamFlow AI.', 'success');
            await loadReport();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        const approvedItems = (reportState.actionItems || []).filter((i) => i.status === 'approved');
        try {
          const statusRes = await apiRequest('/api/teamflow/status');
          if (!statusRes.connection || statusRes.connection.status !== 'connected') {
            bridgeBody.innerHTML = `
              <div class="alert-banner is-warning">
                <div>
                  TeamFlow AI is not connected or your authorization expired.
                  <a href="/teamflow" data-link style="margin-inline-start: 0.5rem; font-weight: 600;">Connect TeamFlow AI</a>
                </div>
              </div>
            `;
            return;
          }

          const { projects } = await apiRequest('/api/teamflow/projects');
          if (!projects.length) {
            bridgeBody.innerHTML = `<p class="text-muted">No accessible TeamFlow projects found for your account.</p>`;
            return;
          }

          if (approvedItems.length === 0) {
            bridgeBody.innerHTML = `<p class="text-secondary">Approve one or more action items above first, then select a TeamFlow project here to confirm task creation.</p>`;
            return;
          }

          const selectedDefaultId = reportState.meeting.teamflow_project_id || String(projects[0].id);

          bridgeBody.innerHTML = `
            <form id="tf-push-form" class="form-stack">
              <div class="field">
                <label for="tf-project-select">Target TeamFlow AI Project</label>
                <select id="tf-project-select" required>
                  ${projects
                    .map(
                      (p) => `<option value="${escapeHtml(p.id)}" data-name="${escapeHtml(p.name)}" ${String(p.id) === String(selectedDefaultId) ? 'selected' : ''}>[${escapeHtml(p.key)}] ${escapeHtml(p.name)}</option>`
                    )
                    .join('')}
                </select>
              </div>

              <div id="tf-push-items-list" class="form-stack" style="gap: 0.65rem;"></div>

              <div class="checkbox-row">
                <input type="checkbox" id="tf-confirm-push" required>
                <label for="tf-confirm-push">I confirm creating these ${approvedItems.length} task(s) inside the selected TeamFlow AI project.</label>
              </div>

              <button type="submit" class="btn btn-primary" id="tf-push-submit">${icon('layers', 16)} Create Confirmed Tasks in TeamFlow AI</button>
            </form>
          `;

          const projSelect = document.getElementById('tf-project-select');
          const itemsContainer = document.getElementById('tf-push-items-list');

          async function loadMembersAndRender() {
            const projectId = projSelect.value;
            let members = [];
            try {
              const mRes = await apiRequest(`/api/teamflow/projects/${projectId}/members`);
              members = mRes.members || [];
            } catch {
              members = [];
            }

            itemsContainer.innerHTML = approvedItems
              .map(
                (item) => `
                  <div class="meeting-row" data-push-row="${escapeHtml(item.id)}">
                    <div style="min-width: 220px; flex: 1;">
                      <strong>${escapeHtml(item.title)}</strong>
                      <div class="text-muted" style="font-size: 0.8rem;">Priority: ${escapeHtml(item.priority)}${item.suggested_deadline ? ` · Due ${escapeHtml(item.suggested_deadline)}` : ''}</div>
                    </div>
                    <div class="field" style="min-width: 220px;">
                      <label for="assign-${escapeHtml(item.id)}" style="font-size: 0.78rem;">Assign TeamFlow member</label>
                      <select id="assign-${escapeHtml(item.id)}" data-assignee-for="${escapeHtml(item.id)}">
                        <option value="">Unassigned</option>
                        ${members
                          .map((m) => {
                            const u = m.user || {};
                            const label = u.full_name || u.username || u.email || `User #${m.user_id}`;
                            const matchesOwner =
                              item.suggested_owner &&
                              label.toLowerCase().includes(item.suggested_owner.toLowerCase());
                            return `<option value="${escapeHtml(m.user_id)}" ${matchesOwner ? 'selected' : ''}>${escapeHtml(label)} (${escapeHtml(m.project_role)})</option>`;
                          })
                          .join('')}
                      </select>
                    </div>
                  </div>
                `
              )
              .join('');
          }

          projSelect.addEventListener('change', loadMembersAndRender);
          await loadMembersAndRender();

          document.getElementById('tf-push-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = document.getElementById('tf-push-submit');
            btn.disabled = true;
            btn.textContent = 'Creating tasks in TeamFlow AI...';

            try {
              const selectedOpt = projSelect.options[projSelect.selectedIndex];
              const projectId = Number(projSelect.value);
              const projectName = selectedOpt?.dataset?.name || selectedOpt?.textContent || '';

              const itemsPayload = approvedItems.map((item) => {
                const assigneeVal = document.querySelector(`[data-assignee-for="${item.id}"]`)?.value;
                return {
                  actionItemId: item.id,
                  title: item.title,
                  description: item.description || '',
                  priority: item.priority || 'MEDIUM',
                  assigneeId: assigneeVal ? Number(assigneeVal) : null,
                  dueDate: item.suggested_deadline || null
                };
              });

              const pushRes = await apiRequest(`/api/teamflow/meetings/${meetingId}/push-tasks`, {
                method: 'POST',
                body: {
                  projectId,
                  projectName,
                  confirm: true,
                  items: itemsPayload
                }
              });

              showToast(`Created ${pushRes.createdReferences.length} task(s) in TeamFlow AI.`, 'success');
              await loadReport();
            } catch (err) {
              showToast(err.message, 'error');
              btn.disabled = false;
              btn.innerHTML = `${icon('layers', 16)} Create Confirmed Tasks in TeamFlow AI`;
            }
          });
        } catch (err) {
          bridgeBody.innerHTML = `<div class="alert-banner is-error">${escapeHtml(err.message)}</div>`;
        }
      }

      genBtn.addEventListener('click', async () => {
        genBtn.disabled = true;
        genBtn.textContent = 'Analyzing Meeting...';
        try {
          await apiRequest(`/api/meetings/${meetingId}/intelligence/generate`, { method: 'POST' });
          showToast('Meeting Intelligence report generated.', 'success');
          await loadReport();
        } catch (err) {
          showToast(err.message, 'error');
        } finally {
          genBtn.disabled = false;
          genBtn.innerHTML = `${icon('sparkles', 16)} Generate AI Report`;
        }
      });

      await loadReport();
    }
  };
}
