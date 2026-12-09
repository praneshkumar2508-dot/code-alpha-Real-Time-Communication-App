import { icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';

export function renderForgotPasswordPage() {
  return {
    title: 'Forgot Password — VYRA',
    shell: 'public',
    html: `
      <section class="auth-shell">
        <div class="auth-card">
          <a href="/login" data-link class="btn btn-ghost btn-sm" style="margin-inline-start: -0.5rem; margin-bottom: 0.75rem;">
            ${icon('arrowLeft', 15)}
            <span>Back to Sign In</span>
          </a>

          <h1 style="font-size: 1.55rem;">Reset your password</h1>
          <p class="text-secondary" style="margin-top: 0.35rem; font-size: 0.92rem;">
            Enter the email address associated with your VYRA account and we will send you a secure, single-use reset link.
          </p>

          <div id="forgot-feedback" aria-live="polite" style="margin-block: 1.15rem 1rem;"></div>

          <form id="form-forgot" class="form-stack" method="post" novalidate>
            <div class="field">
              <label for="forgot-email">Registered email address</label>
              <input
                type="email"
                id="forgot-email"
                name="email"
                autocomplete="username"
                inputmode="email"
                spellcheck="false"
                enterkeyhint="done"
                required
              >
              <span class="field-error" id="forgot-email-err" hidden></span>
            </div>

            <button type="submit" class="btn btn-primary" id="forgot-submit">
              ${icon('mail', 16)}
              <span>Send reset link</span>
            </button>
          </form>
        </div>
      </section>
    `,
    mount: () => {
      const form = document.getElementById('form-forgot');
      const feedback = document.getElementById('forgot-feedback');
      const emailInput = document.getElementById('forgot-email');
      const errEl = document.getElementById('forgot-email-err');
      const submitBtn = document.getElementById('forgot-submit');

      const validateEmail = () => {
        if (!emailInput.checkValidity()) {
          emailInput.setAttribute('aria-invalid', 'true');
          errEl.textContent = emailInput.validationMessage;
          errEl.hidden = false;
          return false;
        }
        emailInput.removeAttribute('aria-invalid');
        errEl.textContent = '';
        errEl.hidden = true;
        return true;
      };

      let touched = false;
      emailInput.addEventListener('input', () => {
        touched = true;
        if (emailInput.getAttribute('aria-invalid') === 'true' && emailInput.checkValidity()) {
          validateEmail();
        }
      });
      emailInput.addEventListener('blur', () => {
        if (touched) validateEmail();
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        feedback.innerHTML = '';

        if (!validateEmail()) {
          emailInput.focus();
          return;
        }

        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Sending reset link...</span>`;

        try {
          const res = await apiRequest('/api/auth/forgot-password', {
            method: 'POST',
            auth: false,
            body: { email: emailInput.value.trim() }
          });

          feedback.innerHTML = `
            <div class="alert-banner is-success" role="status" style="flex-direction: column; gap: 0.5rem;">
              <span>${escapeHtml(res.message)}</span>
            </div>
          `;
          form.reset();
        } catch (err) {
          feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `${icon('mail', 16)} <span>Send reset link</span>`;
        }
      });
    }
  };
}
