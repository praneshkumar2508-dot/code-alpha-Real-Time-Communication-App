import { apiRequest } from '../core/api.js';
import { escapeHtml } from '../core/sanitize.js';
import { setState } from '../core/store.js';
import { getSupabaseClient } from '../core/supabase.js';
import { showToast } from '../core/toast.js';

function getSafeRedirect(raw) {
  const value = String(raw || '').trim();
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return '/dashboard';
  }
  return value;
}

export function renderOAuthCallbackPage({ query, navigate }) {
  return {
    title: 'Completing Sign-In — VYRA',
    shell: 'public',
    html: `
      <section class="auth-shell">
        <div class="auth-card" style="text-align: center;">
          <h1 style="font-size: 1.45rem;">Completing Google sign-in</h1>
          <p class="text-secondary" style="margin-top: 0.45rem; font-size: 0.92rem;">
            Verifying your account and establishing your secure VYRA session...
          </p>
          <div id="oauth-callback-status" style="margin-top: 1.25rem;" aria-live="polite">
            <div class="boot-spinner" style="margin-inline: auto;" aria-hidden="true"></div>
          </div>
        </div>
      </section>
    `,
    mount: async () => {
      const statusEl = document.getElementById('oauth-callback-status');

      const rawHash = window.location.hash.startsWith('#')
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(rawHash);
      const code = hashParams.get('code') || query.get('code') || '';
      const redirectTarget = getSafeRedirect(hashParams.get('redirect') || query.get('redirect'));

      // Scrub sensitive single-use code from URL immediately
      if (window.location.hash || window.location.search) {
        window.history.replaceState({}, '', '/auth/callback');
      }

      if (!code) {
        statusEl.innerHTML = `
          <div class="alert-banner is-error" role="alert" style="flex-direction: column; gap: 0.75rem; text-align: left;">
            <span>Missing OAuth callback authorization code.</span>
            <a href="/login" class="btn btn-primary btn-sm" data-link>Return to Sign In</a>
          </div>
        `;
        return;
      }

      try {
        const result = await apiRequest('/api/auth/google/exchange', {
          method: 'POST',
          auth: false,
          body: { code }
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

        showToast('Signed in with Google.', 'success');
        navigate(redirectTarget, { replace: true });
      } catch (err) {
        statusEl.innerHTML = `
          <div class="alert-banner is-error" role="alert" style="flex-direction: column; gap: 0.75rem; text-align: left;">
            <span>${escapeHtml(err.message || 'Unable to complete Google sign-in.')}</span>
            <a href="/login" class="btn btn-primary btn-sm" data-link>Back to Sign In</a>
          </div>
        `;
      }
    }
  };
}
