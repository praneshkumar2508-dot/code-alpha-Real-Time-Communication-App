import { icon } from '../components/Icons.js';
import { getState } from '../core/store.js';

export function renderLandingPage() {
  const { user, config } = getState();
  const caps = config?.capabilities || {};

  return {
    title: 'VYRA — Meet. Collaborate. Execute.',
    shell: 'public',
    html: `
      <section class="landing-hero">
        <div>
          <div class="hero-kicker">
            ${icon('sparkles', 14)}
            <span>Meet. Collaborate. Execute.</span>
          </div>
          <h1 class="hero-title">
            Meetings that turn <span class="hero-accent-text">live decisions</span> into shipped work.
          </h1>
          <p class="hero-subtitle">
            VYRA unifies low-latency SFU video conferencing, synchronized Canvas whiteboarding, encrypted file sharing, AI Meeting Intelligence, and direct task execution inside TeamFlow AI.
          </p>
          <div class="hero-actions">
            ${
              user
                ? `<a href="/dashboard" class="btn btn-primary" data-link>Go to Dashboard ${icon('arrowRight', 16)}</a>`
                : `
                  <a href="/register" class="btn btn-primary" data-link>Create Workspace Account ${icon('arrowRight', 16)}</a>
                  <a href="/login" class="btn btn-secondary" data-link>Sign in</a>
                `
            }
          </div>
        </div>

        <aside class="hero-architecture-panel" aria-label="VYRA Workspace Capabilities">
          <div class="arch-node">
            <div>
              <strong style="font-size: 0.94rem;">Real-Time Media &amp; Signaling</strong>
              <div class="text-muted" style="font-size: 0.82rem; margin-top: 0.15rem;">WebRTC DTLS-SRTP + Socket.io + LiveKit SFU</div>
            </div>
            <span class="badge badge-accent">${caps.livekitConfigured ? 'SFU Ready' : 'WebRTC Ready'}</span>
          </div>
          <div class="arch-node">
            <div>
              <strong style="font-size: 0.94rem;">Shared Canvas &amp; File Vault</strong>
              <div class="text-muted" style="font-size: 0.82rem; margin-top: 0.15rem;">Synchronized drawing, screen share &amp; signed storage</div>
            </div>
            <span class="badge badge-success">Encrypted Transit</span>
          </div>
          <div class="arch-node">
            <div>
              <strong style="font-size: 0.94rem;">VYRA Meeting Intelligence</strong>
              <div class="text-muted" style="font-size: 0.82rem; margin-top: 0.15rem;">Consent-gated transcription, summaries &amp; decisions</div>
            </div>
            <span class="badge badge-accent">Human-in-Loop</span>
          </div>
          <div class="arch-node">
            <div>
              <strong style="font-size: 0.94rem;">TeamFlow AI Bridge</strong>
              <div class="text-muted" style="font-size: 0.82rem; margin-top: 0.15rem;">Review action items &amp; push directly to projects</div>
            </div>
            <span class="badge badge-warning">Verified Sync</span>
          </div>
        </aside>
      </section>

      <section class="landing-section" aria-labelledby="capabilities-heading">
        <h2 id="capabilities-heading" style="font-size: 1.5rem;">Built for end-to-end team execution</h2>
        <p class="text-secondary" style="margin-top: 0.35rem; font-size: 0.95rem;">Every meeting creates durable institutional memory and verified engineering actions.</p>

        <div class="feature-grid">
          <article class="card">
            <span class="feature-index">01</span>
            <h3 style="font-size: 1.05rem;">Multi-User Video &amp; Screen Share</h3>
            <p class="text-secondary" style="margin-top: 0.45rem; font-size: 0.9rem;">
              Device preview lobby, host admission controls, active speaker tracking, and crisp window or tab screen sharing.
            </p>
          </article>
          <article class="card">
            <span class="feature-index">02</span>
            <h3 style="font-size: 1.05rem;">Collaborative Whiteboard</h3>
            <p class="text-secondary" style="margin-top: 0.45rem; font-size: 0.9rem;">
              Real-time Canvas API drawing with freehand, shapes, text, color palette, persistent snapshots, and PNG export.
            </p>
          </article>
          <article class="card">
            <span class="feature-index">03</span>
            <h3 style="font-size: 1.05rem;">Meeting-to-Workflow Bridge</h3>
            <p class="text-secondary" style="margin-top: 0.45rem; font-size: 0.9rem;">
              AI extracts suggested decisions and tasks—nothing is created in TeamFlow AI until you review, assign, and confirm.
            </p>
          </article>
        </div>
      </section>
    `,
    mount: () => {}
  };
}
