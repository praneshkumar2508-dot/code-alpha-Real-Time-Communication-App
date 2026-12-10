import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml, formatDateTime } from '../core/sanitize.js';
import { showToast } from '../core/toast.js';

const PRIORITY_BADGE = {
  CRITICAL: 'badge-danger',
  HIGH: 'badge-danger',
  MEDIUM: 'badge-warning',
  LOW: 'badge-neutral'
};

const STATUS_LABELS = {
  TODO: 'Pending (To Do)',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed'
};

function renderMigrationBanner() {
  return `
    <div class="alert-banner is-warning" role="alert">
      <div>
        <strong>Database migration required:</strong>
        Run <code>supabase/migrations/004_language_and_walkthrough.sql</code> in the Supabase SQL Editor to enable VYRA Projects, Tasks, and the Campus Connect AI Walkthrough.
      </div>
    </div>
  `;
}

export function renderProjectsPage(ctx) {
  const projectId = ctx?.params?.id || null;
  const navigate = ctx?.navigate || ((url) => { window.location.href = url; });

  return {
    title: projectId ? 'Project Workspace — VYRA' : 'Projects & Tasks — VYRA',
    shell: 'app',
    html: `
      <div id="projects-root">
        <div class="card"><p class="text-secondary">Loading projects...</p></div>
      </div>
    `,
    async mount() {
      const root = document.getElementById('projects-root');
      let filterMode = 'all';

      const loadList = async () => {
        try {
          const { projects } = await apiRequest('/api/projects');
          const visible = projects.filter((p) => {
            if (filterMode === 'real') return !p.is_walkthrough;
            if (filterMode === 'walkthrough') return Boolean(p.is_walkthrough);
            return true;
          });

          root.innerHTML = `
            <header class="page-header">
              <div>
                <h1 class="page-title">Projects &amp; Task Tracking</h1>
                <p class="text-secondary" style="margin-top: 0.25rem;">
                  Manage project teams, track individual deliverables, and keep walkthrough practice isolated from production work.
                </p>
              </div>
              <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                <a href="/walkthrough" class="btn btn-secondary">${icon('compass', 15)} Campus Connect AI Walkthrough</a>
              </div>
            </header>

            <section class="grid-2" style="align-items: start; margin-bottom: 1.25rem;">
              <article class="card">
                <h2 style="font-size: 1rem; margin-bottom: 0.75rem;">Create Project</h2>
                <form id="create-project-form" class="form-stack">
                  <div class="field">
                    <label for="project-name-input">Project name</label>
                    <input id="project-name-input" type="text" required minlength="2" maxlength="140" placeholder="e.g. Mobile Banking v2">
                  </div>
                  <div class="field">
                    <label for="project-desc-input">Description</label>
                    <textarea id="project-desc-input" rows="3" placeholder="Project scope and objectives"></textarea>
                  </div>
                  <button type="submit" class="btn btn-primary" id="create-project-btn">
                    ${icon('plus', 15)} Create Project
                  </button>
                </form>
              </article>

              <article class="card">
                <h2 style="font-size: 1rem; margin-bottom: 0.5rem;">Filter Workspace</h2>
                <p class="text-secondary" style="font-size: 0.86rem; margin-bottom: 0.9rem;">
                  Walkthrough sample projects are tagged separately so they never mix with your real team projects.
                </p>
                <div style="display: flex; gap: 0.45rem; flex-wrap: wrap;">
                  <button type="button" class="btn btn-sm ${filterMode === 'all' ? 'btn-primary' : 'btn-secondary'}" data-filter="all">All (${projects.length})</button>
                  <button type="button" class="btn btn-sm ${filterMode === 'real' ? 'btn-primary' : 'btn-secondary'}" data-filter="real">Workspace Projects (${projects.filter((p) => !p.is_walkthrough).length})</button>
                  <button type="button" class="btn btn-sm ${filterMode === 'walkthrough' ? 'btn-primary' : 'btn-secondary'}" data-filter="walkthrough">Walkthrough Sample (${projects.filter((p) => p.is_walkthrough).length})</button>
                </div>
              </article>
            </section>

            <section class="card">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.85rem;">
                <h2 style="font-size: 1rem;">Projects (${visible.length})</h2>
              </div>
              ${
                visible.length === 0
                  ? `<div class="empty-state">
                      <p class="text-secondary">No projects in this view yet.</p>
                    </div>`
                  : `<div class="meeting-list">
                      ${visible
                        .map(
                          (p) => `
                          <article class="meeting-row" style="align-items: center;">
                            <div style="display: grid; gap: 0.3rem;">
                              <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                                <strong style="font-size: 0.98rem;">${escapeHtml(p.name)}</strong>
                                ${
                                  p.is_walkthrough
                                    ? '<span class="badge badge-accent">Walkthrough Sample</span>'
                                    : '<span class="badge badge-neutral">Project</span>'
                                }
                              </div>
                              <p class="text-secondary" style="font-size: 0.84rem; margin: 0;">${escapeHtml(p.description || 'No description provided.')}</p>
                              <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; font-size: 0.78rem; color: var(--text-muted);">
                                <span>Members: ${p.memberCount || 0}</span>
                                <span>Tasks: ${p.taskStats?.total || 0} total (${p.taskStats?.completed || 0} completed, ${p.taskStats?.inProgress || 0} in progress)</span>
                              </div>
                            </div>
                            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                              <a href="/projects/${escapeHtml(p.id)}" class="btn btn-primary btn-sm">Open Workspace</a>
                            </div>
                          </article>
                        `
                        )
                        .join('')}
                    </div>`
              }
            </section>
          `;

          root.querySelectorAll('[data-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
              filterMode = btn.dataset.filter;
              loadList();
            });
          });

          root.querySelector('#create-project-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const submitBtn = root.querySelector('#create-project-btn');
            const name = root.querySelector('#project-name-input').value.trim();
            const description = root.querySelector('#project-desc-input').value.trim();
            submitBtn.disabled = true;
            try {
              const { project } = await apiRequest('/api/projects', {
                method: 'POST',
                body: { name, description }
              });
              showToast(`Created project "${project.name}".`, 'success');
              navigate(`/projects/${project.id}`);
            } catch (err) {
              showToast(err.message, 'error');
            } finally {
              submitBtn.disabled = false;
            }
          });
        } catch (err) {
          if (err.code === 'MIGRATION_REQUIRED') {
            root.innerHTML = renderMigrationBanner();
            return;
          }
          root.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        }
      };

      const loadDetail = async () => {
        try {
          const data = await apiRequest(`/api/projects/${projectId}`);
          const { project, members = [], tasks = [], meetings = [], decisions = [], summaries = [] } = data;
          const summaryByMeeting = new Map(summaries.map((s) => [s.meeting_id, s]));

          const todoTasks = tasks.filter((t) => t.status === 'TODO');
          const inProgressTasks = tasks.filter((t) => t.status === 'IN_PROGRESS');
          const completedTasks = tasks.filter((t) => t.status === 'COMPLETED');

          const renderTaskCard = (task) => `
            <article class="task-card" data-task-id="${escapeHtml(task.id)}">
              <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 0.45rem;">
                <strong style="font-size: 0.9rem;">${escapeHtml(task.title)}</strong>
                <span class="badge ${PRIORITY_BADGE[task.priority] || 'badge-neutral'}">${escapeHtml(task.priority)}</span>
              </div>
              ${task.description ? `<p class="text-secondary" style="font-size: 0.82rem; margin: 0;">${escapeHtml(task.description)}</p>` : ''}
              <div style="display: grid; gap: 0.2rem; font-size: 0.77rem; color: var(--text-muted);">
                <span>Assignee: <strong style="color: var(--text-primary);">${escapeHtml(task.assigned_member_name || 'Unassigned')}</strong></span>
                <span>Due: ${escapeHtml(task.due_date || 'Not set')}</span>
              </div>
              <div style="display: flex; align-items: center; gap: 0.45rem; margin-top: 0.25rem;">
                <select class="task-status-select" aria-label="Update status for ${escapeHtml(task.title)}" data-task-status="${escapeHtml(task.id)}" style="flex: 1; font-size: 0.8rem; padding: 0.35rem 0.5rem; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-canvas);">
                  <option value="TODO" ${task.status === 'TODO' ? 'selected' : ''}>${STATUS_LABELS.TODO}</option>
                  <option value="IN_PROGRESS" ${task.status === 'IN_PROGRESS' ? 'selected' : ''}>${STATUS_LABELS.IN_PROGRESS}</option>
                  <option value="COMPLETED" ${task.status === 'COMPLETED' ? 'selected' : ''}>${STATUS_LABELS.COMPLETED}</option>
                </select>
                <button type="button" class="btn btn-secondary btn-sm" data-delete-task="${escapeHtml(task.id)}" title="Delete task">
                  ${icon('trash', 13)}
                </button>
              </div>
            </article>
          `;

          root.innerHTML = `
            <header class="page-header">
              <div>
                <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.35rem;">
                  <a href="/projects" class="btn btn-secondary btn-sm">${icon('arrowLeft', 14)} All Projects</a>
                  ${
                    project.is_walkthrough
                      ? '<span class="badge badge-accent">Walkthrough Sample Project</span>'
                      : '<span class="badge badge-neutral">Project Workspace</span>'
                  }
                </div>
                <h1 class="page-title">${escapeHtml(project.name)}</h1>
                <p class="text-secondary" style="margin-top: 0.25rem;">${escapeHtml(project.description || '')}</p>
              </div>
              ${
                project.is_walkthrough
                  ? `<a href="/walkthrough" class="btn btn-primary">${icon('compass', 15)} Open Walkthrough</a>`
                  : ''
              }
            </header>

            <section class="stats-grid" style="margin-bottom: 1.25rem;">
              <article class="stat-card">
                <div class="stat-label">Team Members</div>
                <div class="stat-value">${members.length}</div>
              </article>
              <article class="stat-card">
                <div class="stat-label">Pending (To Do)</div>
                <div class="stat-value">${todoTasks.length}</div>
              </article>
              <article class="stat-card">
                <div class="stat-label">In Progress</div>
                <div class="stat-value">${inProgressTasks.length}</div>
              </article>
              <article class="stat-card">
                <div class="stat-label">Completed</div>
                <div class="stat-value">${completedTasks.length}</div>
              </article>
            </section>

            <section id="tasks" class="card" style="margin-bottom: 1.25rem;">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.9rem; flex-wrap: wrap; gap: 0.5rem;">
                <h2 style="font-size: 1.05rem;">Project Task Board (${tasks.length})</h2>
                <span class="text-muted" style="font-size: 0.8rem;">Status updates persist immediately in PostgreSQL.</span>
              </div>

              <div class="task-columns" style="margin-bottom: 1.25rem;">
                <div class="task-column">
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <strong style="font-size: 0.88rem;">To Do</strong>
                    <span class="badge badge-neutral">${todoTasks.length}</span>
                  </div>
                  ${todoTasks.length ? todoTasks.map(renderTaskCard).join('') : '<p class="text-muted" style="font-size: 0.8rem;">No pending tasks.</p>'}
                </div>

                <div class="task-column">
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <strong style="font-size: 0.88rem;">In Progress</strong>
                    <span class="badge badge-warning">${inProgressTasks.length}</span>
                  </div>
                  ${inProgressTasks.length ? inProgressTasks.map(renderTaskCard).join('') : '<p class="text-muted" style="font-size: 0.8rem;">No tasks in progress.</p>'}
                </div>

                <div class="task-column">
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <strong style="font-size: 0.88rem;">Completed</strong>
                    <span class="badge badge-success">${completedTasks.length}</span>
                  </div>
                  ${completedTasks.length ? completedTasks.map(renderTaskCard).join('') : '<p class="text-muted" style="font-size: 0.8rem;">No completed tasks yet.</p>'}
                </div>
              </div>

              <form id="add-task-form" class="card" style="background: var(--bg-subtle); border-style: dashed;">
                <h3 style="font-size: 0.94rem; margin-bottom: 0.65rem;">Assign New Task</h3>
                <div class="grid-2" style="gap: 0.65rem;">
                  <div class="field">
                    <label for="proj-task-title">Task title</label>
                    <input id="proj-task-title" type="text" required minlength="2" placeholder="e.g. Build student registration form">
                  </div>
                  <div class="field">
                    <label for="proj-task-member">Assign to member</label>
                    <select id="proj-task-member">
                      <option value="">Unassigned</option>
                      ${members
                        .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.member_name)} (${escapeHtml(m.role)})</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label for="proj-task-priority">Priority</label>
                    <select id="proj-task-priority">
                      <option value="HIGH">High</option>
                      <option value="MEDIUM" selected>Medium</option>
                      <option value="LOW">Low</option>
                      <option value="CRITICAL">Critical</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="proj-task-due">Due date</label>
                    <input id="proj-task-due" type="date">
                  </div>
                </div>
                <div class="field" style="margin-top: 0.65rem;">
                  <label for="proj-task-desc">Description</label>
                  <textarea id="proj-task-desc" rows="2" placeholder="Acceptance criteria and implementation details"></textarea>
                </div>
                <div style="margin-top: 0.75rem;">
                  <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 14)} Add &amp; Assign Task</button>
                </div>
              </form>
            </section>

            <section class="grid-2" style="align-items: start;">
              <article class="card">
                <h2 style="font-size: 1rem; margin-bottom: 0.75rem;">Team Members (${members.length})</h2>
                <ul class="meeting-list" style="margin-bottom: 0.9rem;">
                  ${members
                    .map(
                      (m) => `
                      <li class="meeting-row" style="padding: 0.65rem;">
                        <div>
                          <strong style="font-size: 0.9rem;">${escapeHtml(m.member_name)}</strong>
                          <div class="text-muted" style="font-size: 0.78rem;">${escapeHtml(m.role)}${m.member_email ? ` · ${escapeHtml(m.member_email)}` : ''}</div>
                        </div>
                        ${
                          m.is_walkthrough_sample
                            ? '<span class="badge badge-accent">Sample</span>'
                            : '<span class="badge badge-neutral">Member</span>'
                        }
                      </li>
                    `
                    )
                    .join('')}
                </ul>
                <form id="add-member-form" class="form-stack" style="border-top: 1px solid var(--border-subtle); padding-top: 0.85rem;">
                  <h3 style="font-size: 0.9rem;">Add Team Member</h3>
                  <div class="field">
                    <label for="member-name-in">Name</label>
                    <input id="member-name-in" type="text" required minlength="2" placeholder="Team member name">
                  </div>
                  <div class="field">
                    <label for="member-role-in">Role</label>
                    <input id="member-role-in" type="text" required minlength="2" placeholder="e.g. Frontend Developer">
                  </div>
                  <div class="field">
                    <label for="member-email-in">Email (optional)</label>
                    <input id="member-email-in" type="email" placeholder="member@example.com">
                  </div>
                  <button type="submit" class="btn btn-secondary btn-sm">${icon('plus', 14)} Add Member</button>
                </form>
              </article>

              <article class="card">
                <h2 style="font-size: 1rem; margin-bottom: 0.75rem;">Linked Meetings &amp; Decisions</h2>
                ${
                  meetings.length === 0
                    ? '<p class="text-secondary" style="font-size: 0.86rem;">No meetings linked to this project yet.</p>'
                    : `<ul class="meeting-list" style="margin-bottom: 1rem;">
                        ${meetings
                          .map((m) => {
                            const hasSummary = summaryByMeeting.has(m.id);
                            return `
                              <li class="meeting-row" style="padding: 0.65rem;">
                                <div>
                                  <strong style="font-size: 0.9rem;">${escapeHtml(m.title)}</strong>
                                  <div class="text-muted" style="font-size: 0.78rem;">
                                    ${escapeHtml(m.meeting_code)} · ${escapeHtml(m.status)} · ${formatDateTime(m.created_at)}
                                  </div>
                                </div>
                                <div style="display: flex; gap: 0.4rem;">
                                  ${
                                    m.status === 'active'
                                      ? `<a href="/room/${escapeHtml(m.id)}" class="btn btn-primary btn-sm">Open Room</a>`
                                      : ''
                                  }
                                  <a href="/reports/${escapeHtml(m.id)}" class="btn btn-secondary btn-sm">${hasSummary ? 'Summary' : 'Report'}</a>
                                </div>
                              </li>
                            `;
                          })
                          .join('')}
                      </ul>`
                }

                <h3 style="font-size: 0.92rem; margin-bottom: 0.5rem;">Recorded Project Decisions (${decisions.length})</h3>
                ${
                  decisions.length === 0
                    ? '<p class="text-muted" style="font-size: 0.84rem;">No decisions recorded yet.</p>'
                    : `<ul class="meeting-list">
                        ${decisions
                          .map(
                            (d) => `
                            <li class="meeting-row" style="padding: 0.65rem; display: grid; gap: 0.25rem;">
                              <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.4rem;">
                                <strong style="font-size: 0.86rem;">${escapeHtml(d.title)}</strong>
                                <span class="badge badge-success">${escapeHtml(d.status)}</span>
                              </div>
                              ${d.rationale ? `<p class="text-secondary" style="font-size: 0.8rem; margin: 0;">${escapeHtml(d.rationale)}</p>` : ''}
                              <span class="text-muted" style="font-size: 0.75rem;">
                                Owner: ${escapeHtml(d.responsible_person || d.decided_by || 'Team')}${d.decision_date ? ` · ${escapeHtml(d.decision_date)}` : ''}
                              </span>
                            </li>
                          `
                          )
                          .join('')}
                      </ul>`
                }
              </article>
            </section>
          `;

          if (window.location.search.includes('tab=tasks') || window.location.hash === '#tasks') {
            root.querySelector('#tasks')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }

          root.querySelectorAll('[data-task-status]').forEach((select) => {
            select.addEventListener('change', async () => {
              const taskId = select.dataset.taskStatus;
              try {
                await apiRequest(`/api/projects/${projectId}/tasks/${taskId}`, {
                  method: 'PATCH',
                  body: { status: select.value }
                });
                showToast('Task status updated.', 'success');
                await loadDetail();
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          });

          root.querySelectorAll('[data-delete-task]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const taskId = btn.dataset.deleteTask;
              try {
                await apiRequest(`/api/projects/${projectId}/tasks/${taskId}`, { method: 'DELETE' });
                showToast('Task removed.', 'info');
                await loadDetail();
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          });

          root.querySelector('#add-task-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            try {
              await apiRequest(`/api/projects/${projectId}/tasks`, {
                method: 'POST',
                body: {
                  title: root.querySelector('#proj-task-title').value.trim(),
                  description: root.querySelector('#proj-task-desc').value.trim(),
                  assigned_member_id: root.querySelector('#proj-task-member').value || null,
                  priority: root.querySelector('#proj-task-priority').value,
                  due_date: root.querySelector('#proj-task-due').value || null,
                  status: 'TODO'
                }
              });
              showToast('Task created and assigned.', 'success');
              await loadDetail();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });

          root.querySelector('#add-member-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            try {
              await apiRequest(`/api/projects/${projectId}/members`, {
                method: 'POST',
                body: {
                  member_name: root.querySelector('#member-name-in').value.trim(),
                  role: root.querySelector('#member-role-in').value.trim(),
                  member_email: root.querySelector('#member-email-in').value.trim()
                }
              });
              showToast('Team member added.', 'success');
              await loadDetail();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        } catch (err) {
          if (err.code === 'MIGRATION_REQUIRED') {
            root.innerHTML = renderMigrationBanner();
            return;
          }
          root.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        }
      };

      if (projectId) {
        await loadDetail();
      } else {
        await loadList();
      }
    }
  };
}
