import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';
import { showToast } from '../core/toast.js';

export function renderResetPasswordPage({ query, navigate }) {
  const token = String(query.get('token') || '').trim();

  return {
    title: 'Choose New Password — VYRA',
    shell: 'public',
    html: `
      <section class="auth-shell">
        <div class="auth-card">
          <h1 style="font-size: 1.55rem;">Create a new password</h1>
          <p class="text-secondary" style="margin-top: 0.35rem; font-size: 0.92rem;">
            Choose a strong password of at least 8 characters for your VYRA account.
          </p>

          <div id="reset-feedback" aria-live="polite" style="margin-block: 1.15rem 1rem;">
            <div class="alert-banner" role="status">Verifying your reset link...</div>
          </div>

          <form id="form-reset" class="form-stack" method="post" hidden novalidate>
            <div class="field">
              <label for="reset-pw">New password</label>
              <span id="reset-pw-hint" class="field-hint">Use at least 8 characters.</span>
              <div class="password-wrap">
                <input
                  type="password"
                  id="reset-pw"
                  name="password"
                  autocomplete="new-password"
                  aria-describedby="reset-pw-hint"
                  minlength="8"
                  maxlength="128"
                  enterkeyhint="next"
                  required
                >
                <button
                  type="button"
                  class="password-toggle"
                  id="toggle-reset-pw"
                  aria-pressed="false"
                  aria-label="Show password"
                >
                  ${icon('eye', 18)}
                </button>
              </div>
              <span class="field-error" id="reset-pw-err" hidden></span>
            </div>

            <div class="field">
              <label for="reset-confirm">Confirm new password</label>
              <div class="password-wrap">
                <input
                  type="password"
                  id="reset-confirm"
                  name="confirmPassword"
                  autocomplete="new-password"
                  minlength="8"
                  maxlength="128"
                  enterkeyhint="done"
                  required
                >
                <button
                  type="button"
                  class="password-toggle"
                  id="toggle-reset-confirm"
                  aria-pressed="false"
                  aria-label="Show password"
                >
                  ${icon('eye', 18)}
                </button>
              </div>
              <span class="field-error" id="reset-confirm-err" hidden></span>
            </div>

            <button type="submit" class="btn btn-primary" id="reset-submit">Update Password</button>
          </form>

          <p class="text-secondary" style="margin-top: 1.35rem; text-align: center; font-size: 0.9rem;">
            <a href="/login" data-link style="font-weight: 600;">Return to Sign In</a>
          </p>
        </div>
      </section>
    `,
    mount: async () => {
      const feedback = document.getElementById('reset-feedback');
      const form = document.getElementById('form-reset');
      const pwInput = document.getElementById('reset-pw');
      const confirmInput = document.getElementById('reset-confirm');
      const pwErr = document.getElementById('reset-pw-err');
      const confirmErr = document.getElementById('reset-confirm-err');
      const submitBtn = document.getElementById('reset-submit');

      if (!token) {
        feedback.innerHTML = `
          <div class="alert-banner is-error" role="alert" style="flex-direction: column; gap: 0.65rem;">
            <span>Missing password reset token. Please use the link sent to your email or request a new one.</span>
            <a href="/forgot-password" class="btn btn-secondary btn-sm" data-link>Request Password Reset</a>
          </div>
        `;
        return;
      }

      try {
        await apiRequest(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`, {
          auth: false
        });
        feedback.innerHTML = '';
        form.hidden = false;
      } catch (err) {
        feedback.innerHTML = `
          <div class="alert-banner is-error" role="alert" style="flex-direction: column; gap: 0.65rem;">
            <span>${escapeHtml(err.message)}</span>
            <a href="/forgot-password" class="btn btn-secondary btn-sm" data-link>Request a new reset link</a>
          </div>
        `;
        return;
      }

      const bindToggle = (btnId, input) => {
        const btn = document.getElementById(btnId);
        btn?.addEventListener('click', () => {
          const showing = input.type === 'text';
          input.type = showing ? 'password' : 'text';
          btn.setAttribute('aria-pressed', String(!showing));
          btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
          btn.innerHTML = icon(showing ? 'eye' : 'eyeOff', 18);
        });
      };
      bindToggle('toggle-reset-pw', pwInput);
      bindToggle('toggle-reset-confirm', confirmInput);

      const validatePasswords = () => {
        let valid = true;

        if (!pwInput.checkValidity()) {
          pwInput.setAttribute('aria-invalid', 'true');
          pwErr.textContent = pwInput.validationMessage;
          pwErr.hidden = false;
          valid = false;
        } else {
          pwInput.removeAttribute('aria-invalid');
          pwErr.textContent = '';
          pwErr.hidden = true;
        }

        if (!confirmInput.value) {
          confirmInput.setAttribute('aria-invalid', 'true');
          confirmErr.textContent = 'Please confirm your new password.';
          confirmErr.hidden = false;
          valid = false;
        } else if (confirmInput.value !== pwInput.value) {
          confirmInput.setAttribute('aria-invalid', 'true');
          confirmErr.textContent = 'Passwords do not match.';
          confirmErr.hidden = false;
          valid = false;
        } else {
          confirmInput.removeAttribute('aria-invalid');
          confirmErr.textContent = '';
          confirmErr.hidden = true;
        }

        return valid;
      };

      pwInput.addEventListener('input', () => {
        if (pwInput.getAttribute('aria-invalid') === 'true' || confirmInput.value) {
          validatePasswords();
        }
      });
      confirmInput.addEventListener('input', () => {
        if (confirmInput.getAttribute('aria-invalid') === 'true' || confirmInput.value) {
          validatePasswords();
        }
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        feedback.innerHTML = '';

        if (!validatePasswords()) {
          (pwInput.getAttribute('aria-invalid') === 'true' ? pwInput : confirmInput).focus();
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating password...';

        try {
          const res = await apiRequest('/api/auth/reset-password', {
            method: 'POST',
            auth: false,
            body: {
              token,
              password: pwInput.value,
              confirmPassword: confirmInput.value
            }
          });

          form.hidden = true;
          feedback.innerHTML = `
            <div class="alert-banner is-success" role="status" style="flex-direction: column; gap: 0.75rem;">
              <span>${escapeHtml(res.message)}</span>
              <a href="/login" class="btn btn-primary btn-sm" data-link>Sign in now</a>
            </div>
          `;
          showToast('Password updated successfully.', 'success');
        } catch (err) {
          feedback.innerHTML = `
            <div class="alert-banner is-error" role="alert" style="flex-direction: column; gap: 0.65rem;">
              <span>${escapeHtml(err.message)}</span>
              ${
                err.code === 'RESET_TOKEN_EXPIRED' || err.code === 'RESET_TOKEN_USED' || err.code === 'INVALID_RESET_TOKEN'
                  ? `<a href="/forgot-password" class="btn btn-secondary btn-sm" data-link>Request a new reset link</a>`
                  : ''
              }
            </div>
          `;
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Update Password';
        }
      });
    }
  };
}
