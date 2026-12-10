import { icon } from '../components/Icons.js';
import { mountWhiteboard } from '../components/Whiteboard.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';
import { getState } from '../core/store.js';
import { showToast } from '../core/toast.js';

const STEPS = [
  { num: 1, label: 'Project & Team' },
  { num: 2, label: 'Planning Meeting' },
  { num: 3, label: 'Project Decisions' },
  { num: 4, label: 'Assign Tasks' },
  { num: 5, label: 'Meeting Summary' },
  { num: 6, label: 'Task Progress' },
  { num: 7, label: 'Follow-Up Review' },
  { num: 8, label: 'Completion' }
];

const SUGGESTED_DECISIONS = [
  {
    title: 'Student registration will be the first development priority.',
    description: 'Deliver student onboarding, campus email verification, and profile setup in Sprint 1.',
    rationale: 'All downstream campus event RSVP and recommendation flows require verified student accounts.',
    status: 'CONFIRMED'
  },
  {
    title: 'PostgreSQL will be used for database management.',
    description: 'Model student profiles, campus events, communication channels, and tasks in relational PostgreSQL schemas.',
    rationale: 'Provides transactional consistency, indexing, and foreign-key integrity for campus records.',
    status: 'CONFIRMED'
  },
  {
    title: 'The team will implement the registration module before event management.',
    description: 'Sequence backend registration APIs and UI before building event creation and RSVPs.',
    rationale: 'Prevents rework when integrating authenticated organizer and student permissions.',
    status: 'CONFIRMED'
  },
  {
    title: 'The team will review the initial implementation in the next meeting.',
    description: 'Hold a dedicated progress review checkpoint after Sprint 1 UI, API, and schema deliverables.',
    rationale: 'Keeps frontend, backend, and database work aligned continuously.',
    status: 'CONFIRMED'
  }
];

const SUGGESTED_TASKS = [
  {
    title: 'Design the Student Registration UI',
    priority: 'HIGH',
    description: 'Create the registration form and user-friendly interface.',
    roleHint: 'Frontend Lead'
  },
  {
    title: 'Develop Student Registration APIs',
    priority: 'HIGH',
    description: 'Implement the backend registration endpoints and validation.',
    roleHint: 'Backend Engineer'
  },
  {
    title: 'Design the Database Schema',
    priority: 'MEDIUM',
    description: 'Create the required database structure for student registration.',
    roleHint: 'Database Architect'
  }
];

function nextDueDate(daysAhead = 5) {
  const dt = new Date(Date.now() + daysAhead * 86400000);
  return dt.toISOString().slice(0, 10);
}

export function renderWalkthroughPage({ navigate }) {
  return {
    title: 'Campus Connect AI Walkthrough — VYRA',
    shell: 'app',
    html: `
      <div id="walkthrough-root" class="walkthrough-shell">
        <div class="card"><p class="text-secondary">Loading Campus Connect AI practical walkthrough...</p></div>
      </div>
    `,
    async mount() {
      const root = document.getElementById('walkthrough-root');
      let bundle = null;
      let activeStep = 1;
      let wbCleanup = null;
      const userName = getState().profile?.display_name || getState().user?.email?.split('@')[0] || 'Project Lead';

      const cleanupStepWidgets = () => {
        if (wbCleanup) {
          wbCleanup();
          wbCleanup = null;
        }
      };

      const fetchState = async () => {
        bundle = await apiRequest('/api/walkthrough/state');
        if (bundle?.progress?.current_step) {
          activeStep = Math.min(8, Math.max(1, bundle.progress.current_step));
        }
      };

      const setStep = async (nextStep, markCompleted = false) => {
        activeStep = nextStep;
        if (bundle?.progress) {
          const payload = { current_step: nextStep };
          if (markCompleted) payload.status = 'completed';
          bundle = await apiRequest('/api/walkthrough/step', {
            method: 'PATCH',
            body: payload
          });
        }
        render();
      };

      const renderIntro = () => {
        const defaults = bundle?.defaults || {};
        root.innerHTML = `
          <header class="page-header">
            <div>
              <span class="badge badge-accent" style="margin-bottom: 0.4rem;">Practical Team Simulation · Isolated Sample Data</span>
              <h1 class="page-title">Campus Connect AI — Practical Walkthrough</h1>
              <p class="text-secondary" style="margin-top: 0.3rem; max-width: 72ch;">
                Experience a complete real-world product workflow inside VYRA: set up the Campus Connect AI project, conduct a project planning meeting, finalize persisted decisions, assign individual tasks to sample team members, generate a structured meeting summary, and track sprint progress.
              </p>
            </div>
          </header>

          <section class="grid-2" style="align-items: start;">
            <article class="card">
              <h2 style="font-size: 1.05rem; margin-bottom: 0.65rem;">What You Will Accomplish</h2>
              <ol style="padding-left: 1.25rem; display: grid; gap: 0.5rem; color: var(--text-secondary); font-size: 0.92rem;">
                <li>Create the isolated <strong>${escapeHtml(defaults.name || 'Campus Connect AI')}</strong> project and team roster.</li>
                <li>Run <strong>Campus Connect AI — Project Planning Meeting</strong> across 4 topics with live notes, whiteboard, and optional multilingual subtitles.</li>
                <li>Record editable project decisions saved directly to PostgreSQL.</li>
                <li>Assign prioritized tasks to individual sample team members.</li>
                <li>End the planning meeting and inspect a structured summary built from your real records.</li>
                <li>Update task progress and hold a follow-up progress review meeting.</li>
              </ol>
              <div style="display: flex; gap: 0.65rem; flex-wrap: wrap; margin-top: 1.25rem;">
                <button type="button" class="btn btn-primary" id="wt-start-btn">${icon('compass', 16)} Start Walkthrough</button>
                <button type="button" class="btn btn-secondary" id="wt-dismiss-btn">Exit to Dashboard</button>
              </div>
            </article>

            <article class="card" style="background: var(--bg-subtle);">
              <h2 style="font-size: 1.05rem; margin-bottom: 0.55rem;">Safe Practice Guarantee</h2>
              <p class="text-secondary" style="font-size: 0.9rem; line-height: 1.55;">
                Sample team members (<strong>Maya Lin</strong>, <strong>Arjun Patel</strong>, <strong>Priya Nair</strong>) are stored as clearly marked project roster entries rather than real authentication accounts. Restarting the walkthrough resets cleanly without creating duplicate projects.
              </p>
            </article>
          </section>
        `;

        root.querySelector('#wt-start-btn')?.addEventListener('click', async (ev) => {
          ev.currentTarget.disabled = true;
          try {
            bundle = await apiRequest('/api/walkthrough/start', {
              method: 'POST',
              body: { restart: false }
            });
            activeStep = bundle.progress?.current_step || 1;
            render();
          } catch (err) {
            showToast(err.message, 'error');
            ev.currentTarget.disabled = false;
          }
        });

        root.querySelector('#wt-dismiss-btn')?.addEventListener('click', async () => {
          await apiRequest('/api/walkthrough/dismiss', { method: 'POST' }).catch(() => {});
          navigate('/dashboard');
        });
      };

      const renderStep1 = () => {
        const project = bundle.project;
        const members = bundle.members || [];
        const defaults = bundle.defaults || {};
        const editableMembers = members.length > 0 ? members : defaults.sampleMembers || [];

        return `
          <article class="card">
            <h2 style="font-size: 1.1rem; margin-bottom: 0.4rem;">Step 1: Create the Campus Connect AI Project &amp; Team</h2>
            <p class="text-secondary" style="font-size: 0.9rem; margin-bottom: 1rem;">
              Review or customize the isolated Campus Connect AI project details and sample squad members, then save to PostgreSQL.
            </p>

            <form id="wt-step1-form" class="form-stack">
              <div class="field">
                <label for="wt-proj-name">Project name</label>
                <input id="wt-proj-name" type="text" required value="${escapeHtml(project?.name || defaults.name || 'Campus Connect AI')}">
              </div>
              <div class="field">
                <label for="wt-proj-desc">Description</label>
                <textarea id="wt-proj-desc" rows="3" required>${escapeHtml(project?.description || defaults.description || '')}</textarea>
              </div>

              <div>
                <h3 style="font-size: 0.92rem; margin-bottom: 0.5rem;">Sample Project Team Members (${editableMembers.length})</h3>
                <ul class="meeting-list">
                  ${editableMembers
                    .map(
                      (m) => `
                      <li class="meeting-row" style="padding: 0.65rem;">
                        <div>
                          <strong style="font-size: 0.9rem;">${escapeHtml(m.member_name)}</strong>
                          <div class="text-muted" style="font-size: 0.78rem;">${escapeHtml(m.role)} · ${escapeHtml(m.member_email || '')}</div>
                        </div>
                        <span class="badge badge-accent">Sample Member</span>
                      </li>
                    `
                    )
                    .join('')}
                </ul>
              </div>

              <div style="display: flex; gap: 0.65rem; flex-wrap: wrap;">
                <button type="submit" class="btn btn-primary" id="wt-save-project-btn">
                  ${project ? 'Update Project & Continue' : 'Create Project & Continue'} ${icon('arrowRight', 15)}
                </button>
              </div>
            </form>
          </article>
        `;
      };

      const renderStep2 = () => {
        const project = bundle.project;
        const meeting = bundle.planningMeeting;
        const notes = bundle.planningNotes || [];
        const topics = bundle.defaults?.topics || [];

        if (!project) {
          return `<div class="alert-banner is-warning">Create the Campus Connect AI project in Step 1 first.</div>`;
        }

        return `
          <article class="card">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.85rem;">
              <div>
                <h2 style="font-size: 1.1rem;">Step 2: Conduct Project Planning Meeting</h2>
                <p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.2rem;">
                  Discuss all four core Campus Connect AI modules using real meeting notes, whiteboard architecture sketches, or live subtitles in the meeting room.
                </p>
              </div>
              ${
                meeting
                  ? `<a href="/room/${escapeHtml(meeting.id)}" class="btn btn-secondary btn-sm" target="_blank" rel="noopener">
                      ${icon('video', 14)} Open Full Meeting Room (Subtitles &amp; Video)
                    </a>`
                  : `<button type="button" class="btn btn-primary" id="wt-launch-meeting-btn">${icon('video', 15)} Start Planning Meeting</button>`
              }
            </div>

            ${
              meeting
                ? `
                  <div class="alert-banner is-info" style="margin-bottom: 1rem;">
                    <span>
                      <strong>Active Meeting:</strong> ${escapeHtml(meeting.title)} · Code: <strong>${escapeHtml(meeting.meeting_code)}</strong> · Status: <strong>${escapeHtml(meeting.status)}</strong>
                    </span>
                  </div>

                  <h3 style="font-size: 0.94rem; margin-bottom: 0.55rem;">Agenda Discussion Topics</h3>
                  <div class="topic-grid" style="margin-bottom: 1rem;">
                    ${topics
                      .map(
                        (t) => `
                        <div class="card" style="background: var(--bg-subtle); padding: 0.85rem;">
                          <strong style="font-size: 0.9rem;">${escapeHtml(t.title)}</strong>
                          <p class="text-secondary" style="font-size: 0.82rem; margin: 0.35rem 0 0.6rem;">${escapeHtml(t.prompt)}</p>
                          <button type="button" class="btn btn-secondary btn-sm" data-prefill-topic="${escapeHtml(`${t.title}: ${t.prompt}`)}">Draft Note on Topic</button>
                        </div>
                      `
                      )
                      .join('')}
                  </div>

                  <div class="grid-2" style="align-items: start; margin-bottom: 1rem;">
                    <div class="card" style="background: var(--bg-subtle);">
                      <h3 style="font-size: 0.94rem; margin-bottom: 0.55rem;">Meeting Discussion Notes (${notes.length})</h3>
                      <form id="wt-note-form" class="form-stack" style="margin-bottom: 0.8rem;">
                        <div class="field">
                          <label for="wt-note-author">Speaker / Author</label>
                          <input id="wt-note-author" type="text" required value="${escapeHtml(userName)}">
                        </div>
                        <div class="field">
                          <label for="wt-note-content">Discussion point</label>
                          <textarea id="wt-note-content" rows="3" required placeholder="Capture key architecture decisions, module priorities, or questions discussed..."></textarea>
                        </div>
                        <button type="submit" class="btn btn-primary btn-sm">Save Discussion Note</button>
                      </form>
                      <ul class="meeting-list">
                        ${
                          notes.length === 0
                            ? '<li class="text-muted" style="font-size: 0.82rem;">No notes recorded yet. Add a note from the discussion topics above.</li>'
                            : notes
                                .map(
                                  (n) => `
                                  <li class="meeting-row" style="padding: 0.55rem; display: grid; gap: 0.2rem;">
                                    <strong style="font-size: 0.82rem;">${escapeHtml(n.author_name)}</strong>
                                    <span style="font-size: 0.84rem;">${escapeHtml(n.content)}</span>
                                  </li>
                                `
                                )
                                .join('')
                        }
                      </ul>
                    </div>

                    <div class="card" style="padding: 0.75rem;">
                      <h3 style="font-size: 0.94rem; margin-bottom: 0.45rem;">Collaborative Meeting Whiteboard</h3>
                      <p class="text-muted" style="font-size: 0.78rem; margin-bottom: 0.55rem;">Sketch module flow (Student Registration → Events → AI Recommendations) and save snapshot.</p>
                      <div id="wt-whiteboard-mount" class="whiteboard-stage" style="max-height: 360px;"></div>
                    </div>
                  </div>

                  <div style="display: flex; justify-content: flex-end; gap: 0.6rem;">
                    <button type="button" class="btn btn-primary" id="wt-to-step3-btn">Proceed to Project Decisions ${icon('arrowRight', 15)}</button>
                  </div>
                `
                : ''
            }
          </article>
        `;
      };

      const renderStep3 = () => {
        const meeting = bundle.planningMeeting;
        const decisions = bundle.planningDecisions || [];
        const members = bundle.members || [];

        if (!meeting) {
          return `<div class="alert-banner is-warning">Start the Campus Connect AI Planning Meeting in Step 2 first.</div>`;
        }

        return `
          <article class="card">
            <h2 style="font-size: 1.1rem; margin-bottom: 0.35rem;">Step 3: Record &amp; Finalize Project Decisions</h2>
            <p class="text-secondary" style="font-size: 0.88rem; margin-bottom: 1rem;">
              Record persistent decisions for Campus Connect AI. Each decision includes title, description, rationale, status, responsible person, and date.
            </p>

            <div class="card" style="background: var(--bg-subtle); margin-bottom: 1rem;">
              <h3 style="font-size: 0.92rem; margin-bottom: 0.5rem;">Suggested Planning Decisions (Click to Load &amp; Customize)</h3>
              <div style="display: flex; gap: 0.45rem; flex-wrap: wrap;">
                ${SUGGESTED_DECISIONS.map(
                  (d, idx) =>
                    `<button type="button" class="btn btn-secondary btn-sm" data-suggest-dec="${idx}">${escapeHtml(d.title)}</button>`
                ).join('')}
              </div>
            </div>

            <form id="wt-decision-form" class="card" style="margin-bottom: 1rem;">
              <h3 style="font-size: 0.94rem; margin-bottom: 0.65rem;">Add Decision</h3>
              <div class="grid-2" style="gap: 0.65rem;">
                <div class="field">
                  <label for="wt-dec-title">Decision title</label>
                  <input id="wt-dec-title" type="text" required minlength="2" placeholder="e.g. Student registration will be the first development priority.">
                </div>
                <div class="field">
                  <label for="wt-dec-owner">Responsible person</label>
                  <input id="wt-dec-owner" type="text" list="wt-member-names" value="${escapeHtml(members[0]?.member_name || userName)}">
                  <datalist id="wt-member-names">
                    <option value="${escapeHtml(userName)}"></option>
                    ${members.map((m) => `<option value="${escapeHtml(m.member_name)}"></option>`).join('')}
                  </datalist>
                </div>
                <div class="field">
                  <label for="wt-dec-status">Final status</label>
                  <select id="wt-dec-status">
                    <option value="CONFIRMED" selected>CONFIRMED</option>
                    <option value="PROPOSED">PROPOSED</option>
                    <option value="REVISED">REVISED</option>
                  </select>
                </div>
                <div class="field">
                  <label for="wt-dec-date">Decision date</label>
                  <input id="wt-dec-date" type="date" value="${new Date().toISOString().slice(0, 10)}">
                </div>
              </div>
              <div class="field" style="margin-top: 0.65rem;">
                <label for="wt-dec-desc">Description</label>
                <textarea id="wt-dec-desc" rows="2" placeholder="What the team agreed to build or adopt"></textarea>
              </div>
              <div class="field" style="margin-top: 0.65rem;">
                <label for="wt-dec-reason">Reason for the decision</label>
                <textarea id="wt-dec-reason" rows="2" placeholder="Technical or product rationale"></textarea>
              </div>
              <div style="margin-top: 0.75rem;">
                <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 14)} Save Decision</button>
              </div>
            </form>

            <h3 style="font-size: 0.96rem; margin-bottom: 0.55rem;">Saved Decisions (${decisions.length})</h3>
            ${
              decisions.length === 0
                ? '<p class="text-secondary" style="font-size: 0.86rem;">No decisions saved yet. Use a suggestion above or write your own decision.</p>'
                : `<ul class="meeting-list" style="margin-bottom: 1rem;">
                    ${decisions
                      .map(
                        (d) => `
                        <li class="meeting-row" style="display: grid; gap: 0.45rem;">
                          <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                            <strong>${escapeHtml(d.title)}</strong>
                            <select data-edit-dec-status="${escapeHtml(d.id)}" aria-label="Status for ${escapeHtml(d.title)}" style="font-size: 0.78rem; padding: 0.25rem 0.5rem; border-radius: var(--radius-sm); border: 1px solid var(--border-strong);">
                              <option value="PROPOSED" ${d.status === 'PROPOSED' ? 'selected' : ''}>PROPOSED</option>
                              <option value="CONFIRMED" ${d.status === 'CONFIRMED' ? 'selected' : ''}>CONFIRMED</option>
                              <option value="REVISED" ${d.status === 'REVISED' ? 'selected' : ''}>REVISED</option>
                            </select>
                          </div>
                          ${d.description ? `<p class="text-secondary" style="font-size: 0.84rem; margin: 0;">${escapeHtml(d.description)}</p>` : ''}
                          ${d.rationale ? `<p class="text-muted" style="font-size: 0.8rem; margin: 0;"><strong>Reason:</strong> ${escapeHtml(d.rationale)}</p>` : ''}
                          <span class="text-muted" style="font-size: 0.76rem;">
                            Responsible: ${escapeHtml(d.responsible_person || d.decided_by || 'Team')} · Date: ${escapeHtml(d.decision_date || 'Today')}
                          </span>
                        </li>
                      `
                      )
                      .join('')}
                  </ul>`
            }

            <div style="display: flex; justify-content: flex-end; gap: 0.6rem;">
              <button type="button" class="btn btn-primary" id="wt-to-step4-btn">Proceed to Task Assignment ${icon('arrowRight', 15)}</button>
            </div>
          </article>
        `;
      };

      const renderStep4 = () => {
        const project = bundle.project;
        const members = bundle.members || [];
        const tasks = bundle.tasks || [];
        const meeting = bundle.planningMeeting;

        if (!project) {
          return `<div class="alert-banner is-warning">Create the Campus Connect AI project in Step 1 first.</div>`;
        }

        return `
          <article class="card">
            <h2 style="font-size: 1.1rem; margin-bottom: 0.35rem;">Step 4: Assign Separate Tasks to Team Members</h2>
            <p class="text-secondary" style="font-size: 0.88rem; margin-bottom: 1rem;">
              Create real database-backed tasks linked to Campus Connect AI and assign each deliverable to a team member.
            </p>

            <div class="card" style="background: var(--bg-subtle); margin-bottom: 1rem;">
              <h3 style="font-size: 0.92rem; margin-bottom: 0.5rem;">Suggested Individual Tasks (Click to Load into Form)</h3>
              <div style="display: flex; gap: 0.45rem; flex-wrap: wrap;">
                ${SUGGESTED_TASKS.map(
                  (t, idx) =>
                    `<button type="button" class="btn btn-secondary btn-sm" data-suggest-task="${idx}">${escapeHtml(t.title)} (${escapeHtml(t.priority)})</button>`
                ).join('')}
              </div>
            </div>

            <form id="wt-task-form" class="card" style="margin-bottom: 1rem;">
              <div class="grid-2" style="gap: 0.65rem;">
                <div class="field">
                  <label for="wt-task-title">Task title</label>
                  <input id="wt-task-title" type="text" required minlength="2" placeholder="e.g. Design the Student Registration UI">
                </div>
                <div class="field">
                  <label for="wt-task-member">Assigned team member</label>
                  <select id="wt-task-member" required>
                    ${members
                      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.member_name)} — ${escapeHtml(m.role)}</option>`)
                      .join('')}
                  </select>
                </div>
                <div class="field">
                  <label for="wt-task-priority">Priority</label>
                  <select id="wt-task-priority">
                    <option value="HIGH">High</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low</option>
                  </select>
                </div>
                <div class="field">
                  <label for="wt-task-due">Due date</label>
                  <input id="wt-task-due" type="date" value="${nextDueDate(5)}">
                </div>
              </div>
              <div class="field" style="margin-top: 0.65rem;">
                <label for="wt-task-desc">Task description</label>
                <textarea id="wt-task-desc" rows="2" required placeholder="Detailed implementation expectations"></textarea>
              </div>
              <input type="hidden" id="wt-task-meeting" value="${escapeHtml(meeting?.id || '')}">
              <div style="margin-top: 0.75rem;">
                <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 14)} Assign Task to Member</button>
              </div>
            </form>

            <h3 style="font-size: 0.96rem; margin-bottom: 0.55rem;">Assigned Project Tasks (${tasks.length})</h3>
            ${
              tasks.length === 0
                ? '<p class="text-secondary" style="font-size: 0.86rem;">No tasks assigned yet. Assign tasks for UI, API, and Database Schema above.</p>'
                : `<ul class="meeting-list" style="margin-bottom: 1rem;">
                    ${tasks
                      .map(
                        (t) => `
                        <li class="meeting-row">
                          <div style="display: grid; gap: 0.25rem;">
                            <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                              <strong>${escapeHtml(t.title)}</strong>
                              <span class="badge ${t.priority === 'HIGH' ? 'badge-danger' : 'badge-warning'}">${escapeHtml(t.priority)}</span>
                              <span class="badge badge-neutral">${escapeHtml(t.status)}</span>
                            </div>
                            <p class="text-secondary" style="font-size: 0.83rem; margin: 0;">${escapeHtml(t.description || '')}</p>
                            <span class="text-muted" style="font-size: 0.77rem;">
                              Assigned to: <strong>${escapeHtml(t.assigned_member_name || 'Unassigned')}</strong> · Due: ${escapeHtml(t.due_date || 'Not set')}
                            </span>
                          </div>
                        </li>
                      `
                      )
                      .join('')}
                  </ul>`
            }

            <div style="display: flex; justify-content: flex-end; gap: 0.6rem;">
              <button type="button" class="btn btn-primary" id="wt-to-step5-btn">End Meeting &amp; Generate Summary ${icon('arrowRight', 15)}</button>
            </div>
          </article>
        `;
      };

      const renderStep5 = () => {
        const meeting = bundle.planningMeeting;
        const summary = bundle.planningSummary;
        const notes = bundle.planningNotes || [];
        const decisions = bundle.planningDecisions || [];
        const tasks = bundle.tasks || [];
        const topics = bundle.defaults?.topics || [];

        if (!meeting) {
          return `<div class="alert-banner is-warning">Run Step 2 first.</div>`;
        }

        return `
          <article class="card">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.9rem;">
              <div>
                <h2 style="font-size: 1.1rem;">Step 5: End Meeting &amp; Structured Meeting Summary</h2>
                <p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.2rem;">
                  Finalize the planning meeting and generate an accurate summary grounded in saved topics, notes, decisions, and tasks.
                </p>
              </div>
              <button type="button" class="btn btn-primary" id="wt-generate-summary-btn">
                ${icon('sparkles', 15)} ${summary ? 'Regenerate Summary' : 'End Meeting & Generate Summary'}
              </button>
            </div>

            ${
              summary
                ? `
                  <div class="card" style="background: var(--bg-subtle); display: grid; gap: 1rem;">
                    <div>
                      <span class="badge badge-success" style="margin-bottom: 0.35rem;">Saved Meeting Summary · ${escapeHtml(summary.model_used || 'extractive')}</span>
                      <h3 style="font-size: 1.05rem;">${escapeHtml(meeting.title)}</h3>
                      <p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.25rem;"><strong>Meeting Purpose:</strong> Plan architecture, module priorities, and initial sprint deliverables for Campus Connect AI.</p>
                      <p style="margin-top: 0.5rem; font-size: 0.92rem;">${escapeHtml(summary.summary_text)}</p>
                    </div>

                    <div>
                      <h4 style="font-size: 0.9rem; margin-bottom: 0.35rem;">Topics Discussed</h4>
                      <ul style="padding-left: 1.2rem; font-size: 0.86rem; color: var(--text-secondary);">
                        ${topics.map((t) => `<li>${escapeHtml(t.title)} — ${escapeHtml(t.prompt)}</li>`).join('')}
                      </ul>
                    </div>

                    <div>
                      <h4 style="font-size: 0.9rem; margin-bottom: 0.35rem;">Important Discussion Points (${notes.length})</h4>
                      ${
                        notes.length
                          ? `<ul style="padding-left: 1.2rem; font-size: 0.86rem; color: var(--text-secondary);">
                              ${notes.map((n) => `<li><strong>${escapeHtml(n.author_name)}:</strong> ${escapeHtml(n.content)}</li>`).join('')}
                            </ul>`
                          : '<p class="text-muted" style="font-size: 0.84rem;">Topics reviewed across all four Campus Connect AI modules.</p>'
                      }
                    </div>

                    <div>
                      <h4 style="font-size: 0.9rem; margin-bottom: 0.35rem;">Finalized Decisions (${decisions.length})</h4>
                      ${
                        decisions.length
                          ? `<ul style="padding-left: 1.2rem; font-size: 0.86rem; color: var(--text-secondary);">
                              ${decisions
                                .map(
                                  (d) =>
                                    `<li><strong>${escapeHtml(d.title)}</strong> [${escapeHtml(d.status)}] — Owner: ${escapeHtml(d.responsible_person || d.decided_by || 'Team')}${d.decision_date ? ` (${escapeHtml(d.decision_date)})` : ''}</li>`
                                )
                                .join('')}
                            </ul>`
                          : '<p class="text-muted" style="font-size: 0.84rem;">No decisions recorded.</p>'
                      }
                    </div>

                    <div>
                      <h4 style="font-size: 0.9rem; margin-bottom: 0.35rem;">Assigned Tasks, Owners, Priorities &amp; Due Dates (${tasks.length})</h4>
                      ${
                        tasks.length
                          ? `<ul style="padding-left: 1.2rem; font-size: 0.86rem; color: var(--text-secondary);">
                              ${tasks
                                .map(
                                  (t) =>
                                    `<li><strong>${escapeHtml(t.title)}</strong> — Responsible: ${escapeHtml(t.assigned_member_name || 'Unassigned')} | Priority: ${escapeHtml(t.priority)} | Due: ${escapeHtml(t.due_date || 'Not set')} | Status: ${escapeHtml(t.status)}</li>`
                                )
                                .join('')}
                            </ul>`
                          : '<p class="text-muted" style="font-size: 0.84rem;">No tasks assigned.</p>'
                      }
                    </div>

                    <div>
                      <h4 style="font-size: 0.9rem; margin-bottom: 0.25rem;">Next Meeting Action Items</h4>
                      <p class="text-secondary" style="font-size: 0.86rem; margin: 0;">Review completed Student Registration UI, API validation endpoints, and PostgreSQL schema in the Progress Review Follow-Up meeting.</p>
                    </div>
                  </div>

                  <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.6rem; margin-top: 1rem;">
                    <a href="/reports/${escapeHtml(meeting.id)}" class="btn btn-secondary btn-sm">Open Full Meeting Report</a>
                    <button type="button" class="btn btn-primary" id="wt-to-step6-btn">Proceed to Progress Tracking ${icon('arrowRight', 15)}</button>
                  </div>
                `
                : `<p class="text-secondary" style="font-size: 0.9rem;">Click <strong>End Meeting &amp; Generate Summary</strong> to end the planning meeting and persist the meeting summary.</p>`
            }
          </article>
        `;
      };

      const renderStep6 = () => {
        const project = bundle.project;
        const tasks = bundle.tasks || [];
        const todo = tasks.filter((t) => t.status === 'TODO');
        const inProgress = tasks.filter((t) => t.status === 'IN_PROGRESS');
        const completed = tasks.filter((t) => t.status === 'COMPLETED');

        if (!project) return `<div class="alert-banner is-warning">Create the project in Step 1 first.</div>`;

        const taskCard = (t) => `
          <div class="task-card">
            <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.4rem;">
              <strong style="font-size: 0.88rem;">${escapeHtml(t.title)}</strong>
              <span class="badge ${t.priority === 'HIGH' ? 'badge-danger' : 'badge-warning'}">${escapeHtml(t.priority)}</span>
            </div>
            <span class="text-muted" style="font-size: 0.78rem;">Assignee: ${escapeHtml(t.assigned_member_name || 'Unassigned')} · Due: ${escapeHtml(t.due_date || 'TBD')}</span>
            <select data-wt-task-status="${escapeHtml(t.id)}" aria-label="Status for ${escapeHtml(t.title)}" style="font-size: 0.8rem; padding: 0.35rem 0.5rem; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-canvas);">
              <option value="TODO" ${t.status === 'TODO' ? 'selected' : ''}>Pending (To Do)</option>
              <option value="IN_PROGRESS" ${t.status === 'IN_PROGRESS' ? 'selected' : ''}>In Progress</option>
              <option value="COMPLETED" ${t.status === 'COMPLETED' ? 'selected' : ''}>Completed</option>
            </select>
          </div>
        `;

        return `
          <article class="card">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.6rem; margin-bottom: 0.9rem;">
              <div>
                <h2 style="font-size: 1.1rem;">Step 6: Track &amp; Update Team Progress</h2>
                <p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.2rem;">
                  Team members update task progress directly in the project board while the project manager monitors Pending, In Progress, and Completed deliverables.
                </p>
              </div>
              <a href="/projects/${escapeHtml(project.id)}?tab=tasks" class="btn btn-secondary btn-sm">Open in Project Area</a>
            </div>

            <div class="task-columns" style="margin-bottom: 1rem;">
              <div class="task-column">
                <strong>Pending (${todo.length})</strong>
                ${todo.length ? todo.map(taskCard).join('') : '<p class="text-muted" style="font-size: 0.8rem;">None pending.</p>'}
              </div>
              <div class="task-column">
                <strong>In Progress (${inProgress.length})</strong>
                ${inProgress.length ? inProgress.map(taskCard).join('') : '<p class="text-muted" style="font-size: 0.8rem;">None in progress.</p>'}
              </div>
              <div class="task-column">
                <strong>Completed (${completed.length})</strong>
                ${completed.length ? completed.map(taskCard).join('') : '<p class="text-muted" style="font-size: 0.8rem;">Mark a task Completed to test progress review.</p>'}
              </div>
            </div>

            <div style="display: flex; justify-content: flex-end;">
              <button type="button" class="btn btn-primary" id="wt-to-step7-btn">Proceed to Follow-Up Review ${icon('arrowRight', 15)}</button>
            </div>
          </article>
        `;
      };

      const renderStep7 = () => {
        const followup = bundle.followupMeeting;
        const notes = bundle.followupNotes || [];
        const decisions = bundle.followupDecisions || [];
        const tasks = bundle.tasks || [];
        const completed = tasks.filter((t) => t.status === 'COMPLETED').length;
        const inProgress = tasks.filter((t) => t.status === 'IN_PROGRESS').length;
        const pending = tasks.filter((t) => t.status === 'TODO').length;

        return `
          <article class="card">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 0.9rem;">
              <div>
                <h2 style="font-size: 1.1rem;">Step 7: Follow-Up Meeting &amp; Progress Review</h2>
                <p class="text-secondary" style="font-size: 0.88rem; margin-top: 0.2rem;">
                  Review task completion metrics in a follow-up meeting and record next-sprint decisions for continuous collaboration.
                </p>
              </div>
              ${
                followup
                  ? `<a href="/room/${escapeHtml(followup.id)}" class="btn btn-secondary btn-sm" target="_blank" rel="noopener">${icon('video', 14)} Open Follow-Up Room</a>`
                  : `<button type="button" class="btn btn-primary" id="wt-launch-followup-btn">${icon('video', 15)} Start Follow-Up Review Meeting</button>`
              }
            </div>

            <section class="stats-grid" style="margin-bottom: 1rem;">
              <article class="stat-card"><div class="stat-label">Completed Tasks</div><div class="stat-value">${completed}</div></article>
              <article class="stat-card"><div class="stat-label">In Progress</div><div class="stat-value">${inProgress}</div></article>
              <article class="stat-card"><div class="stat-label">Pending Tasks</div><div class="stat-value">${pending}</div></article>
            </section>

            ${
              followup
                ? `
                  <div class="grid-2" style="align-items: start; margin-bottom: 1rem;">
                    <form id="wt-followup-note-form" class="card" style="background: var(--bg-subtle);">
                      <h3 style="font-size: 0.94rem; margin-bottom: 0.5rem;">Review Notes (${notes.length})</h3>
                      <div class="field">
                        <label for="wt-fup-note">Progress review summary note</label>
                        <textarea id="wt-fup-note" rows="2" required placeholder="e.g. Registration UI and DB schema completed; ready to start Event Management module."></textarea>
                      </div>
                      <button type="submit" class="btn btn-secondary btn-sm" style="margin-top: 0.55rem;">Save Review Note</button>
                      <ul class="meeting-list" style="margin-top: 0.65rem;">
                        ${notes.map((n) => `<li class="meeting-row" style="padding: 0.5rem;"><span style="font-size: 0.83rem;">${escapeHtml(n.content)}</span></li>`).join('')}
                      </ul>
                    </form>

                    <form id="wt-followup-dec-form" class="card" style="background: var(--bg-subtle);">
                      <h3 style="font-size: 0.94rem; margin-bottom: 0.5rem;">Follow-Up Decisions (${decisions.length})</h3>
                      <div class="field">
                        <label for="wt-fup-dec-title">New decision title</label>
                        <input id="wt-fup-dec-title" type="text" required value="Approve Student Registration milestone and begin Campus Event Management">
                      </div>
                      <div class="field" style="margin-top: 0.5rem;">
                        <label for="wt-fup-dec-reason">Rationale</label>
                        <input id="wt-fup-dec-reason" type="text" value="Core registration schema and validation are ready for event RSVP integration.">
                      </div>
                      <button type="submit" class="btn btn-primary btn-sm" style="margin-top: 0.55rem;">Record Follow-Up Decision</button>
                      <ul class="meeting-list" style="margin-top: 0.65rem;">
                        ${decisions.map((d) => `<li class="meeting-row" style="padding: 0.5rem;"><strong style="font-size: 0.83rem;">${escapeHtml(d.title)}</strong></li>`).join('')}
                      </ul>
                    </form>
                  </div>

                  <div style="display: flex; justify-content: flex-end;">
                    <button type="button" class="btn btn-primary" id="wt-finish-btn">Complete Practical Walkthrough ${icon('check', 15)}</button>
                  </div>
                `
                : ''
            }
          </article>
        `;
      };

      const renderStep8 = () => {
        const project = bundle.project;
        const planning = bundle.planningMeeting;
        const decisions = (bundle.planningDecisions || []).length + (bundle.followupDecisions || []).length;
        const tasks = (bundle.tasks || []).length;

        return `
          <article class="card" style="border-color: var(--status-success-border);">
            <span class="badge badge-success" style="margin-bottom: 0.5rem;">Walkthrough Completed</span>
            <h2 style="font-size: 1.25rem;">Campus Connect AI — Practical Walkthrough Completed</h2>
            <p class="text-secondary" style="margin-top: 0.35rem;">
              You have completed a full collaborative product lifecycle in VYRA backed by persisted PostgreSQL records:
            </p>

            <ul style="padding-left: 1.25rem; margin: 1rem 0; display: grid; gap: 0.45rem; color: var(--text-secondary);">
              <li><strong>Project created:</strong> ${escapeHtml(project?.name || 'Campus Connect AI')} with isolated sample team members.</li>
              <li><strong>Meeting conducted:</strong> Campus Connect AI — Project Planning Meeting.</li>
              <li><strong>Discussion completed:</strong> Student Registration, Event Management, Student Communication, and AI Recommendations.</li>
              <li><strong>Decisions recorded:</strong> ${decisions} persistent project decision(s).</li>
              <li><strong>Individual tasks assigned:</strong> ${tasks} task(s) assigned across team roles.</li>
              <li><strong>Meeting summary generated:</strong> ${bundle.planningSummary ? 'Structured meeting summary saved and accessible.' : 'Ready to inspect in reports.'}</li>
              <li><strong>Progress tracking introduced:</strong> Real task status updates and follow-up progress review meeting.</li>
            </ul>

            <div style="display: flex; gap: 0.65rem; flex-wrap: wrap; margin-top: 1.25rem;">
              ${
                project
                  ? `<a href="/projects/${escapeHtml(project.id)}" class="btn btn-primary">Explore the Project</a>
                     <a href="/projects/${escapeHtml(project.id)}?tab=tasks" class="btn btn-secondary">View Assigned Tasks</a>`
                  : ''
              }
              ${
                planning
                  ? `<a href="/reports/${escapeHtml(planning.id)}" class="btn btn-secondary">View Meeting Summary</a>`
                  : ''
              }
              <button type="button" class="btn btn-secondary" id="wt-restart-btn">Restart Walkthrough</button>
              <a href="/dashboard" class="btn btn-secondary">Exit Walkthrough</a>
            </div>
          </article>
        `;
      };

      const render = () => {
        cleanupStepWidgets();
        if (!bundle) return;

        const status = bundle.progress?.status || 'not_started';
        if (status === 'not_started') {
          renderIntro();
          return;
        }

        let bodyHtml = '';
        if (activeStep === 1) bodyHtml = renderStep1();
        else if (activeStep === 2) bodyHtml = renderStep2();
        else if (activeStep === 3) bodyHtml = renderStep3();
        else if (activeStep === 4) bodyHtml = renderStep4();
        else if (activeStep === 5) bodyHtml = renderStep5();
        else if (activeStep === 6) bodyHtml = renderStep6();
        else if (activeStep === 7) bodyHtml = renderStep7();
        else bodyHtml = renderStep8();

        root.innerHTML = `
          <header class="page-header">
            <div>
              <h1 class="page-title">Campus Connect AI — Practical Walkthrough</h1>
              <p class="text-secondary" style="margin-top: 0.25rem;">Step ${activeStep} of 8: ${escapeHtml(STEPS[activeStep - 1]?.label || '')}</p>
            </div>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <button type="button" class="btn btn-secondary btn-sm" id="wt-restart-top-btn">Restart</button>
              <a href="/dashboard" class="btn btn-secondary btn-sm">Exit Walkthrough</a>
            </div>
          </header>

          <section class="card" style="padding: 1rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.45rem; font-size: 0.84rem;">
              <strong>Walkthrough Progress</strong>
              <span aria-live="polite" class="text-secondary">${activeStep} / 8 steps</span>
            </div>
            <progress class="vyra-progress" aria-label="Campus Connect AI walkthrough progress" max="8" value="${activeStep}"></progress>

            <ol class="walkthrough-stepper" style="margin-top: 0.85rem;">
              ${STEPS.map((s) => {
                const cls = s.num === activeStep ? 'is-active' : s.num < activeStep ? 'is-done' : '';
                return `
                  <li>
                    <button type="button" class="walkthrough-step-btn ${cls}" data-jump-step="${s.num}">
                      <span>Step ${s.num}</span>
                      <span>${escapeHtml(s.label)}</span>
                    </button>
                  </li>
                `;
              }).join('')}
            </ol>
          </section>

          ${bodyHtml}
        `;

        // Navigation bindings
        root.querySelectorAll('[data-jump-step]').forEach((btn) => {
          btn.addEventListener('click', () => {
            setStep(Number(btn.dataset.jumpStep)).catch((err) => showToast(err.message, 'error'));
          });
        });

        const handleRestart = async () => {
          try {
            bundle = await apiRequest('/api/walkthrough/start', {
              method: 'POST',
              body: { restart: true }
            });
            activeStep = 1;
            showToast('Walkthrough reset cleanly with zero duplicate projects.', 'info');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        };
        root.querySelector('#wt-restart-top-btn')?.addEventListener('click', handleRestart);
        root.querySelector('#wt-restart-btn')?.addEventListener('click', handleRestart);

        // Step 1 form
        root.querySelector('#wt-step1-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          const btn = root.querySelector('#wt-save-project-btn');
          btn.disabled = true;
          try {
            bundle = await apiRequest('/api/walkthrough/setup-project', {
              method: 'POST',
              body: {
                name: root.querySelector('#wt-proj-name').value.trim(),
                description: root.querySelector('#wt-proj-desc').value.trim()
              }
            });
            activeStep = 2;
            showToast('Campus Connect AI project & team saved.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          } finally {
            btn.disabled = false;
          }
        });

        // Step 2 planning meeting & whiteboard
        root.querySelector('#wt-launch-meeting-btn')?.addEventListener('click', async (ev) => {
          ev.currentTarget.disabled = true;
          try {
            bundle = await apiRequest('/api/walkthrough/planning-meeting', { method: 'POST' });
            showToast('Planning meeting created.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelectorAll('[data-prefill-topic]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const area = root.querySelector('#wt-note-content');
            if (area) {
              area.value = btn.dataset.prefillTopic;
              area.focus();
            }
          });
        });

        root.querySelector('#wt-note-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          try {
            await apiRequest(`/api/meetings/${bundle.planningMeeting.id}/notes`, {
              method: 'POST',
              body: {
                author_name: root.querySelector('#wt-note-author').value.trim(),
                content: root.querySelector('#wt-note-content').value.trim()
              }
            });
            await fetchState();
            activeStep = 2;
            showToast('Meeting note saved.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        const wbMount = root.querySelector('#wt-whiteboard-mount');
        if (wbMount && bundle.planningMeeting) {
          const wb = mountWhiteboard({ container: wbMount, meetingId: bundle.planningMeeting.id });
          wb.onOpen?.();
          wbCleanup = () => wb.destroy?.();
        }

        root.querySelector('#wt-to-step3-btn')?.addEventListener('click', () => setStep(3));

        // Step 3 decisions
        root.querySelectorAll('[data-suggest-dec]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const item = SUGGESTED_DECISIONS[Number(btn.dataset.suggestDec)];
            if (!item) return;
            root.querySelector('#wt-dec-title').value = item.title;
            root.querySelector('#wt-dec-desc').value = item.description;
            root.querySelector('#wt-dec-reason').value = item.rationale;
            root.querySelector('#wt-dec-status').value = item.status;
          });
        });

        root.querySelector('#wt-decision-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          try {
            await apiRequest(`/api/meetings/${bundle.planningMeeting.id}/decisions`, {
              method: 'POST',
              body: {
                title: root.querySelector('#wt-dec-title').value.trim(),
                description: root.querySelector('#wt-dec-desc').value.trim(),
                rationale: root.querySelector('#wt-dec-reason').value.trim(),
                status: root.querySelector('#wt-dec-status').value,
                responsible_person: root.querySelector('#wt-dec-owner').value.trim(),
                decision_date: root.querySelector('#wt-dec-date').value || null
              }
            });
            await fetchState();
            activeStep = 3;
            showToast('Project decision saved.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelectorAll('[data-edit-dec-status]').forEach((sel) => {
          sel.addEventListener('change', async () => {
            try {
              await apiRequest(`/api/meetings/${bundle.planningMeeting.id}/decisions/${sel.dataset.editDecStatus}`, {
                method: 'PATCH',
                body: { status: sel.value }
              });
              await fetchState();
              activeStep = 3;
              showToast('Decision status updated.', 'success');
              render();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        root.querySelector('#wt-to-step4-btn')?.addEventListener('click', () => setStep(4));

        // Step 4 tasks
        root.querySelectorAll('[data-suggest-task]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const item = SUGGESTED_TASKS[Number(btn.dataset.suggestTask)];
            if (!item) return;
            root.querySelector('#wt-task-title').value = item.title;
            root.querySelector('#wt-task-desc').value = item.description;
            root.querySelector('#wt-task-priority').value = item.priority;
            const memberMatch = (bundle.members || []).find((m) =>
              m.role?.toLowerCase().includes(item.roleHint.toLowerCase())
            );
            if (memberMatch) {
              root.querySelector('#wt-task-member').value = memberMatch.id;
            }
          });
        });

        root.querySelector('#wt-task-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          try {
            await apiRequest(`/api/projects/${bundle.project.id}/tasks`, {
              method: 'POST',
              body: {
                title: root.querySelector('#wt-task-title').value.trim(),
                description: root.querySelector('#wt-task-desc').value.trim(),
                assigned_member_id: root.querySelector('#wt-task-member').value || null,
                priority: root.querySelector('#wt-task-priority').value,
                due_date: root.querySelector('#wt-task-due').value || null,
                meeting_id: root.querySelector('#wt-task-meeting').value || null,
                status: 'TODO'
              }
            });
            await fetchState();
            activeStep = 4;
            showToast('Task assigned and persisted.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelector('#wt-to-step5-btn')?.addEventListener('click', () => setStep(5));

        // Step 5 summary
        root.querySelector('#wt-generate-summary-btn')?.addEventListener('click', async (ev) => {
          ev.currentTarget.disabled = true;
          try {
            bundle = await apiRequest('/api/walkthrough/planning-summary', { method: 'POST' });
            activeStep = 5;
            showToast('Planning meeting ended & summary generated.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelector('#wt-to-step6-btn')?.addEventListener('click', () => setStep(6));

        // Step 6 task progress
        root.querySelectorAll('[data-wt-task-status]').forEach((sel) => {
          sel.addEventListener('change', async () => {
            try {
              await apiRequest(`/api/projects/${bundle.project.id}/tasks/${sel.dataset.wtTaskStatus}`, {
                method: 'PATCH',
                body: { status: sel.value }
              });
              await fetchState();
              activeStep = 6;
              showToast('Task progress saved.', 'success');
              render();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        root.querySelector('#wt-to-step7-btn')?.addEventListener('click', () => setStep(7));

        // Step 7 follow-up meeting
        root.querySelector('#wt-launch-followup-btn')?.addEventListener('click', async (ev) => {
          ev.currentTarget.disabled = true;
          try {
            bundle = await apiRequest('/api/walkthrough/followup-meeting', { method: 'POST' });
            activeStep = 7;
            showToast('Follow-up progress review meeting started.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelector('#wt-followup-note-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          try {
            await apiRequest(`/api/meetings/${bundle.followupMeeting.id}/notes`, {
              method: 'POST',
              body: {
                author_name: userName,
                content: root.querySelector('#wt-fup-note').value.trim()
              }
            });
            await fetchState();
            activeStep = 7;
            showToast('Progress review note saved.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelector('#wt-followup-dec-form')?.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          try {
            await apiRequest(`/api/meetings/${bundle.followupMeeting.id}/decisions`, {
              method: 'POST',
              body: {
                title: root.querySelector('#wt-fup-dec-title').value.trim(),
                rationale: root.querySelector('#wt-fup-dec-reason').value.trim(),
                status: 'CONFIRMED',
                responsible_person: userName,
                decision_date: new Date().toISOString().slice(0, 10)
              }
            });
            await fetchState();
            activeStep = 7;
            showToast('Follow-up decision saved.', 'success');
            render();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        root.querySelector('#wt-finish-btn')?.addEventListener('click', () => setStep(8, true));
      };

      try {
        await fetchState();
        render();
      } catch (err) {
        if (err.code === 'MIGRATION_REQUIRED') {
          root.innerHTML = `
            <div class="alert-banner is-warning" role="alert">
              <span><strong>Database migration required:</strong> Run <code>supabase/migrations/004_language_and_walkthrough.sql</code> in the Supabase SQL Editor to enable the Campus Connect AI Practical Walkthrough.</span>
            </div>
          `;
          return;
        }
        root.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
      }

      return () => cleanupStepWidgets();
    }
  };
}
