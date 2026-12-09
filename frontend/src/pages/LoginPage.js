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

export function renderLoginPage({ query, navigate }) {
  const redirectTarget = getSafeRedirect(query.get('redirect'));
  const presetEmail = query.get('email') || '';
  const oauthError = query.get('oauth_error') || '';
  const oauthMessage = query.get('oauth_message') || '';
  const { config } = getState();
  const supabaseReady = Boolean(config?.capabilities?.supabaseConfigured);
  const googleReady = Boolean(config?.capabilities?.googleOAuthConfigured);

  return {
    title: 'Sign In — VYRA',
    shell: 'public',
    html: `
      <section class="auth-shell">
        <div class="auth-card">
          <h1 style="font-size: 1.6rem;">Sign in to VYRA</h1>
          <p class="text-secondary" style="margin-top: 0.35rem; font-size: 0.92rem;">
            Meet. Collaborate. Execute.
          </p>

          ${
            !supabaseReady
              ? `<div class="alert-banner is-warning" style="margin-top: 1rem;" role="alert">
                  <span>Supabase environment keys are not configured yet. Configure <code>backend/.env</code> to enable sign-in.</span>
                </div>`
              : ''
          }

          <div id="login-feedback" aria-live="polite" style="margin-block: 1.15rem 1rem;">
            ${
              oauthError
                ? `<div class="alert-banner is-error" role="alert">${escapeHtml(
                    oauthMessage || 'Google sign-in could not be completed. Please try again.'
                  )}</div>`
                : ''
            }
          </div>

          <button type="button" class="btn btn-google" id="btn-google-login">
            ${googleLogo(18)}
            <span>Continue with Google</span>
          </button>

          <div class="auth-divider"><span>or continue with email</span></div>

          <form id="form-login" class="form-stack" method="post" novalidate>
            <div class="field">
              <label for="login-email">Email address</label>
              <input
                type="email"
                id="login-email"
                name="email"
                autocomplete="username"
                inputmode="email"
                spellcheck="false"
                enterkeyhint="next"
                value="${escapeHtml(presetEmail)}"
                required
              >
              <span class="field-error" id="login-email-err" hidden></span>
            </div>

            <div class="field">
              <div class="auth-label-row">
                <label for="login-password">Password</label>
                <a href="/forgot-password" data-link class="auth-link-inline">Forgot password?</a>
              </div>
              <div class="password-wrap">
                <input
                  type="password"
                  id="login-password"
                  name="password"
                  autocomplete="current-password"
                  enterkeyhint="done"
                  required
                >
                <button
                  type="button"
                  class="password-toggle"
                  id="toggle-login-pw"
                  aria-pressed="false"
                  aria-label="Show password"
                >
                  ${icon('eye', 18)}
                </button>
              </div>
              <span class="field-error" id="login-password-err" hidden></span>
            </div>

            <button type="submit" class="btn btn-primary" id="login-submit">Sign in to VYRA</button>
          </form>

          <p class="text-secondary" style="margin-top: 1.35rem; text-align: center; font-size: 0.9rem;">
            New to VYRA?
            <a href="/register${redirectTarget !== '/dashboard' ? `?redirect=${encodeURIComponent(redirectTarget)}` : ''}" data-link style="font-weight: 600;">
              Create an account
            </a>
          </p>
        </div>
      </section>
    `,
    mount: () => {
      const formLogin = document.getElementById('form-login');
      const feedback = document.getElementById('login-feedback');
      const emailInput = document.getElementById('login-email');
      const pwInput = document.getElementById('login-password');
      const pwToggle = document.getElementById('toggle-login-pw');
      const googleBtn = document.getElementById('btn-google-login');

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
        [emailInput, document.getElementById('login-email-err')],
        [pwInput, document.getElementById('login-password-err')]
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

      formLogin.addEventListener('submit', async (e) => {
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

        const submitBtn = document.getElementById('login-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';

        const email = emailInput.value.trim();
        const password = pwInput.value;

        try {
          const result = await apiRequest('/api/auth/login', {
            method: 'POST',
            auth: false,
            body: { email, password }
          });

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
          showToast('Signed in to VYRA.', 'success');
          navigate(redirectTarget);
        } catch (err) {
          if (err.code === 'EMAIL_NOT_CONFIRMED') {
            feedback.innerHTML = `
              <div class="alert-banner is-warning" role="alert" style="flex-direction: column; gap: 0.65rem;">
                <span>${escapeHtml(err.message)}</span>
                <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
                  <button type="button" class="btn btn-secondary btn-sm" id="resend-confirm-btn">Resend confirmation email</button>
                </div>
              </div>
            `;
            document.getElementById('resend-confirm-btn')?.addEventListener('click', async (ev) => {
              const btn = ev.currentTarget;
              btn.disabled = true;
              btn.textContent = 'Sending...';
              try {
                const res = await apiRequest('/api/auth/resend-confirmation', {
                  method: 'POST',
                  auth: false,
                  body: { email }
                });
                feedback.innerHTML = `<div class="alert-banner is-success" role="status">${escapeHtml(res.message)}</div>`;
              } catch (resendErr) {
                showToast(resendErr.message, 'error');
                btn.disabled = false;
                btn.textContent = 'Resend confirmation email';
              }
            });
          } else {
            feedback.innerHTML = `<div class="alert-banner is-error" role="alert">${escapeHtml(err.message)}</div>`;
          }
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign in to VYRA';
        }
      });
    }
  };
}
