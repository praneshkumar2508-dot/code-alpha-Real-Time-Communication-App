import { googleLogo, icon } from '../components/Icons.js';
import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';
import { getState, setState } from '../core/store.js';
import { getApiBaseUrl, getSupabaseClient } from '../core/supabase.js';
import { showToast } from '../core/toast.js';

function getSafeRedirect(raw) {
  const value = String(raw || '').trim();
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/dashboard';
  }
  return value;
}

export function renderRegisterPage({ query, navigate }) {
  const redirectTarget = getSafeRedirect(query.get('redirect'));
  const { config } = getState();
  const supabaseReady = Boolean(config?.capabilities?.supabaseConfigured);
  const googleReady = Boolean(config?.capabilities?.googleOAuthConfigured);

  return {
    title: 'Create Account — VYRA',
    shell: 'public',
    html: `
      <section class="auth-shell">
        <div class="auth-card">
          <h1 style="font-size: 1.6rem;">Create your VYRA account</h1>
          <p class="text-secondary" style="margin-top: 0.35rem; font-size: 0.92rem;">
            Start collaborating with real-time rooms, whiteboards, and AI Meeting Intelligence.
          </p>

          ${
            !supabaseReady
              ? `<div class="alert-banner is-warning" style="margin-top: 1rem;" role="alert">
                  <span>Supabase environment keys are not configured yet. Configure <code>backend/.env</code> to enable account creation.</span>
                </div>`
              : ''
          }

          <div id="register-feedback" aria-live="polite" style="margin-block: 1.15rem 1rem;"></div>

          <button type="button" class="btn btn-google" id="btn-google-register">
            ${googleLogo(18)}
            <span>Continue with Google</span>
          </button>

          <div class="auth-divider"><span>or create account with email</span></div>

          <form id="form-register" class="form-stack" method="post" novalidate>
            <div class="field">
              <label for="reg-name">Full name</label>
              <input
                type="text"
                id="reg-name"
                name="displayName"
                autocomplete="name"
                enterkeyhint="next"
                minlength="2"
                maxlength="80"
                required
              >
              <span class="field-error" id="reg-name-err" hidden></span>
            </div>

            <div class="field">
              <label for="reg-email">Work or personal email</label>
              <input
                type="email"
                id="reg-email"
                name="email"
                autocomplete="username"
                inputmode="email"
                spellcheck="false"
                enterkeyhint="next"
                required
              >
              <span class="field-error" id="reg-email-err" hidden></span>
            </div>

            <div class="field">
              <label for="reg-password">Password</label>
              <span id="reg-pw-hint" class="field-hint">Use at least 8 characters. Password managers and pasting are supported.</span>
              <div class="password-wrap">
                <input
                  type="password"
                  id="reg-password"
                  name="password"
                  autocomplete="new-password"
                  aria-describedby="reg-pw-hint"
                  minlength="8"
                  maxlength="128"
                  enterkeyhint="done"
                  required
                >
                <button
                  type="button"
                  class="password-toggle"
                  id="toggle-reg-pw"
                  aria-pressed="false"
                  aria-label="Show password"
                >
                  ${icon('eye', 18)}
                </button>
              </div>
              <span class="field-error" id="reg-password-err" hidden></span>
            </div>

            <button type="submit" class="btn btn-primary" id="reg-submit">Create account</button>
          </form>

          <p class="text-secondary" style="margin-top: 1.35rem; text-align: center; font-size: 0.9rem;">
            Already have a VYRA account?
            <a href="/login${redirectTarget !== '/dashboard' ? `?redirect=${encodeURIComponent(redirectTarget)}` : ''}" data-link style="font-weight: 600;">
              Sign in
            </a>
          </p>
        </div>
      </section>
    `,
    mount: () => {
      const formRegister = document.getElementById('form-register');
      const feedback = document.getElementById('register-feedback');
      const nameInput = document.getElementById('reg-name');
      const emailInput = document.getElementById('reg-email');
      const pwInput = document.getElementById('reg-password');
      const pwToggle = document.getElementById('toggle-reg-pw');
      const googleBtn = document.getElementById('btn-google-register');

      googleBtn?.addEventListener('click', () => {
        if (!googleReady) {
          feedback.innerHTML = `<div class="alert-banner is-warning" role="alert">Google OAuth is not configured on the backend yet. Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in backend environment variables.</div>`;
          return;
        }
        googleBtn.disabled = true;
        googleBtn.innerHTML = `${googleLogo(18)} <span>Redirecting to Google...</span>`;
        const baseUrl = getApiBaseUrl();
        window.location.assign(`${baseUrl}/api/auth/google?redirect=${encodeURIComponent(redirectTarget)}`);
      });

      pwToggle?.addEventListener('click', () => {
        const showing = pwInput.type === 'text';
        pwInput.type = showing ? 'password' : 'text';
        pwToggle.setAttribute('aria-pressed', String(!showing));
        pwToggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        pwToggle.innerHTML = icon(showing ? 'eye' : 'eyeOff', 18);
      });

      const pairs = [
        [nameInput, document.getElementById('reg-name-err')],
        [emailInput, document.getElementById('reg-email-err')],
        [pwInput, document.getElementById('reg-password-err')]
      ];

      const validateField = (input, errEl) => {
        if (!input.checkValidity()) {
          input.setAttribute('aria-invalid', 'true');
          errEl.textContent = input.validationMessage;
          errEl.hidden = false;
          return false;
        }
        input.removeAttribute('aria-invalid');
        errEl.textContent = '';
        errEl.hidden = true;
        return true;
      };

      for (const [input, err] of pairs) {
        let touched = false;
        input.addEventListener('input', () => {
          touched = true;
          if (input.getAttribute('aria-invalid') === 'true' && input.checkValidity()) {
            validateField(input, err);
          }
        });
        input.addEventListener('blur', () => {
          if (touched) validateField(input, err);
        });
      }

      formRegister.addEventListener('submit', async (e) => {
        e.preventDefault();
        feedback.innerHTML = '';

        let firstInvalid = null;
        for (const [input, err] of pairs) {
          if (!validateField(input, err) && !firstInvalid) {
            firstInvalid = input;
          }
        }
        if (firstInvalid) {
          firstInvalid.focus();
          return;
        }

        const submitBtn = document.getElementById('reg-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Creating account...';

        try {
          const displayName = nameInput.value.trim();
          const email = emailInput.value.trim();
          const password = pwInput.value;

          const result = await apiRequest('/api/auth/register', {
            method: 'POST',
            auth: false,
            body: { displayName, email, password }
          });

          if (result.requiresEmailConfirmation || !result.session) {
            feedback.innerHTML = `
              <div class="alert-banner is-success" role="status" style="flex-direction: column; gap: 0.5rem;">
                <span>Account created for <strong>${escapeHtml(email)}</strong>. Please check your inbox and click the confirmation link before signing in.</span>
                <a href="/login?email=${encodeURIComponent(email)}" class="btn btn-secondary btn-sm" data-link>Go to Sign In</a>
              </div>
            `;
            formRegister.reset();
            return;
          }

          const supabase = getSupabaseClient();
          if (supabase && result.session) {
            await supabase.auth.setSession({
              access_token: result.session.access_token,
              refresh_token: result.session.refresh_token
            });
          }

          setState({
            session: result.session,
            user: result.user,
            profile: result.profile
          });
          showToast('Welcome to VYRA!', 'success');
          navigate(redirectTarget);
        } catch (err) {
          feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Create account';
        }
      });
    }
  };
}
