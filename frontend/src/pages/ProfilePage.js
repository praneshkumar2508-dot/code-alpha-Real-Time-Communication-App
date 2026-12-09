import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';
import { getState, setState } from '../core/store.js';
import { showToast } from '../core/toast.js';

export function renderProfilePage() {
  const { profile, user, config } = getState();
  const caps = config?.capabilities || {};

  return {
    title: 'Profile & Settings — VYRA',
    shell: 'app',
    html: `
      <header class="page-header">
        <div>
          <h1 class="page-title">Profile &amp; Workspace Settings</h1>
          <p class="text-secondary" style="margin-top: 0.25rem;">
            Manage your identity, default audio/video preferences, and AI privacy defaults.
          </p>
        </div>
      </header>

      <div class="profile-grid">
        <section class="card" aria-labelledby="profile-form-heading">
          <h2 id="profile-form-heading" style="font-size: 1.15rem; margin-bottom: 1rem;">Account Identity</h2>
          <div id="profile-feedback" aria-live="polite" style="margin-bottom: 0.75rem;"></div>
          <form id="profile-form" class="form-stack">
            <div class="field">
              <label for="prof-email">Email</label>
              <input type="email" id="prof-email" value="${escapeHtml(profile?.email || user?.email || '')}" disabled>
            </div>
            <div class="field">
              <label for="prof-name">Display name</label>
              <input type="text" id="prof-name" name="display_name" autocomplete="name" minlength="2" maxlength="80" value="${escapeHtml(profile?.display_name || '')}" required>
            </div>
            <div class="field">
              <label for="prof-title">Job title / Role</label>
              <input type="text" id="prof-title" name="job_title" maxlength="100" value="${escapeHtml(profile?.job_title || '')}">
            </div>
            <div class="field">
              <label for="prof-org">Organization</label>
              <input type="text" id="prof-org" name="organization" maxlength="120" value="${escapeHtml(profile?.organization || '')}">
            </div>
            <div class="field">
              <label for="prof-bio">Bio</label>
              <textarea id="prof-bio" name="bio" maxlength="500">${escapeHtml(profile?.bio || '')}</textarea>
            </div>

            <fieldset style="border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 1rem;">
              <legend style="padding: 0 0.4rem; font-weight: 600;">Meeting &amp; Privacy Defaults</legend>
              <div class="form-stack" style="gap: 0.75rem; margin-top: 0.5rem;">
                <div class="checkbox-row">
                  <input type="checkbox" id="prof-mic" name="default_mic_on" ${profile?.default_mic_on !== false ? 'checked' : ''}>
                  <label for="prof-mic">Enable microphone by default when entering device lobby</label>
                </div>
                <div class="checkbox-row">
                  <input type="checkbox" id="prof-cam" name="default_cam_on" ${profile?.default_cam_on !== false ? 'checked' : ''}>
                  <label for="prof-cam">Enable camera by default when entering device lobby</label>
                </div>
                <div class="checkbox-row">
                  <input type="checkbox" id="prof-consent" name="transcription_consent_default" ${profile?.transcription_consent_default ? 'checked' : ''}>
                  <label for="prof-consent">Allow live transcription participation by default (always prompts inside meetings)</label>
                </div>
              </div>
            </fieldset>

            <button type="submit" class="btn btn-primary" id="save-profile-btn">Save Profile Settings</button>
          </form>
        </section>

        <section class="card" aria-labelledby="security-status-heading">
          <h2 id="security-status-heading" style="font-size: 1.15rem; margin-bottom: 1rem;">Security &amp; Infrastructure Status</h2>
          <div class="form-stack">
            <div class="arch-node">
              <div>
                <strong>Authentication</strong>
                <div class="text-muted" style="font-size: 0.85rem;">Supabase JWT Bearer &amp; PostgreSQL RLS</div>
              </div>
              <span class="badge ${caps.supabaseConfigured ? 'badge-success' : 'badge-warning'}">
                ${caps.supabaseConfigured ? 'Active' : 'Unconfigured'}
              </span>
            </div>
            <div class="arch-node">
              <div>
                <strong>Media Transport</strong>
                <div class="text-muted" style="font-size: 0.85rem;">WebRTC DTLS-SRTP media encryption</div>
              </div>
              <span class="badge badge-accent">${escapeHtml(caps.mediaMode || 'webrtc')}</span>
            </div>
            <div class="arch-node">
              <div>
                <strong>AI Meeting Intelligence</strong>
                <div class="text-muted" style="font-size: 0.85rem;">Server-side AI keys (never exposed to browser)</div>
              </div>
              <span class="badge ${caps.aiConfigured ? 'badge-success' : 'badge-warning'}">
                ${caps.aiConfigured ? 'AI Provider Ready' : 'Extractive Fallback'}
              </span>
            </div>
          </div>
        </section>
      </div>
    `,
    mount: () => {
      const form = document.getElementById('profile-form');
      const feedback = document.getElementById('profile-feedback');
      const saveBtn = document.getElementById('save-profile-btn');

      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        feedback.innerHTML = '';
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';

        try {
          const payload = {
            display_name: document.getElementById('prof-name').value.trim(),
            job_title: document.getElementById('prof-title').value.trim(),
            organization: document.getElementById('prof-org').value.trim(),
            bio: document.getElementById('prof-bio').value.trim(),
            default_mic_on: document.getElementById('prof-mic').checked,
            default_cam_on: document.getElementById('prof-cam').checked,
            transcription_consent_default: document.getElementById('prof-consent').checked
          };

          const { profile: updated } = await apiRequest('/api/profile', {
            method: 'PATCH',
            body: payload
          });

          setState({ profile: updated });
          showToast('Profile settings saved.', 'success');
          feedback.innerHTML = `<div class="alert-banner is-success" role="status">Your profile preferences have been updated.</div>`;
        } catch (err) {
          feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        } finally {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Profile Settings';
        }
      });
    }
  };
}
