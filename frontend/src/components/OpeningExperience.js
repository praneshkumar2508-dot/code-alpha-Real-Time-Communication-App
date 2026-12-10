const SESSION_STORAGE_KEY = 'vyra.openingShown';
const DEFAULT_SEQUENCE_MS = 3400;
const REDUCED_SEQUENCE_MS = 700;

export function shouldShowOpeningExperience({
  pathname = window.location.pathname,
  search = window.location.search,
  storage = typeof window !== 'undefined' ? window.sessionStorage : null
} = {}) {
  const params = new URLSearchParams(search || '');
  if (params.get('intro') === '1') {
    return true;
  }

  // Never interrupt deep-link authentication callbacks, password resets, or direct meeting rooms
  if (
    pathname.startsWith('/auth/callback') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/room/')
  ) {
    return false;
  }

  try {
    if (storage?.getItem(SESSION_STORAGE_KEY) === '1') {
      return false;
    }
  } catch {
    // Ignore storage read blocks in restricted browsing modes
  }

  return true;
}

export function markOpeningExperienceShown(
  storage = typeof window !== 'undefined' ? window.sessionStorage : null
) {
  try {
    storage?.setItem(SESSION_STORAGE_KEY, '1');
  } catch {
    // Ignore storage write failures
  }
}

export function startOpeningExperience() {
  if (typeof document === 'undefined' || !shouldShowOpeningExperience()) {
    return {
      active: false,
      markAppReady: async () => {},
      skip: async () => {}
    };
  }

  markOpeningExperienceShown();

  const prefersReducedMotion = Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
  );

  const overlay = document.createElement('section');
  overlay.id = 'vyra-opening-overlay';
  overlay.className = 'vyra-opening-overlay';
  overlay.setAttribute('aria-label', 'VYRA workspace welcome sequence');

  overlay.innerHTML = `
    <div class="vyra-opening-backdrop" aria-hidden="true">
      <picture class="vyra-opening-picture">
        <source srcset="/vyra-opening-hero.webp" type="image/webp">
        <img
          src="/vyra-opening-hero.jpg"
          alt=""
          width="1280"
          height="720"
          decoding="async"
          fetchpriority="high"
        >
      </picture>
      <div class="vyra-opening-veil"></div>
      <div class="vyra-opening-grid"></div>
    </div>

    <header class="vyra-opening-topbar">
      <div class="vyra-opening-brand-pill">
        <span class="vyra-opening-dot" aria-hidden="true"></span>
        <span>VYRA Workspace</span>
      </div>
      <button type="button" class="btn btn-secondary btn-sm vyra-opening-skip" id="vyra-opening-skip">
        Skip intro
      </button>
    </header>

    <div class="vyra-opening-stage">
      <aside class="vyra-opening-cards" aria-hidden="true">
        <article class="vyra-float-card vyra-float-card-meeting">
          <div class="vyra-float-head">
            <span class="vyra-float-chip">Live Session</span>
            <span class="vyra-float-lang">EN → TA</span>
          </div>
          <strong class="vyra-float-title">Architecture Planning Sync</strong>
          <div class="vyra-float-line"></div>
          <div class="vyra-float-line is-short"></div>
        </article>

        <article class="vyra-float-card vyra-float-card-project">
          <div class="vyra-float-head">
            <span class="vyra-float-chip">Project Progress</span>
            <span class="vyra-float-metric">78%</span>
          </div>
          <strong class="vyra-float-title">Campus Connect AI</strong>
          <div class="vyra-float-meter">
            <span class="vyra-float-meter-fill"></span>
          </div>
        </article>

        <article class="vyra-float-card vyra-float-card-board">
          <div class="vyra-float-head">
            <span class="vyra-float-chip">Whiteboard Canvas</span>
          </div>
          <svg viewBox="0 0 180 56" width="180" height="56" fill="none">
            <rect x="6" y="14" width="44" height="24" rx="5" stroke="#1d4ed8" stroke-width="1.5" fill="#eff6ff"/>
            <rect x="70" y="14" width="44" height="24" rx="5" stroke="#64748b" stroke-width="1.4" fill="#ffffff"/>
            <rect x="134" y="14" width="40" height="24" rx="5" stroke="#1d4ed8" stroke-width="1.5" fill="#eff6ff"/>
            <path d="M50 26h20M114 26h20" stroke="#2563eb" stroke-width="1.6" stroke-linecap="round"/>
          </svg>
        </article>
      </aside>

      <div class="vyra-opening-center">
        <div class="vyra-orbital-emblem" aria-hidden="true">
          <div class="vyra-orbital-glow"></div>
          <svg class="vyra-orbital-rings" viewBox="0 0 220 220" width="220" height="220" fill="none">
            <circle cx="110" cy="110" r="88" stroke="url(#vyraOrbitGrad)" stroke-width="1.25" stroke-dasharray="6 6"/>
            <ellipse cx="110" cy="110" rx="94" ry="40" transform="rotate(-22 110 110)" stroke="url(#vyraTrailGrad)" stroke-width="1.8"/>
            <ellipse cx="110" cy="110" rx="94" ry="40" transform="rotate(24 110 110)" stroke="url(#vyraTrailGrad)" stroke-width="1.4"/>
            <defs>
              <linearGradient id="vyraOrbitGrad" x1="22" y1="22" x2="198" y2="198" gradientUnits="userSpaceOnUse">
                <stop stop-color="#1d4ed8" stop-opacity="0.55"/>
                <stop offset="1" stop-color="#93c5fd" stop-opacity="0.15"/>
              </linearGradient>
              <linearGradient id="vyraTrailGrad" x1="16" y1="110" x2="204" y2="110" gradientUnits="userSpaceOnUse">
                <stop stop-color="#1d4ed8" stop-opacity="0.1"/>
                <stop offset="0.5" stop-color="#2563eb" stop-opacity="0.9"/>
                <stop offset="1" stop-color="#60a5fa" stop-opacity="0.1"/>
              </linearGradient>
            </defs>
          </svg>
          <div class="vyra-logo-core">
            <svg viewBox="0 0 64 64" width="52" height="52" fill="none">
              <path d="M13 15L32 50L51 15" stroke="#1d4ed8" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M23.5 15L32 30.5L40.5 15" stroke="#2563eb" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>

        <h1 class="vyra-opening-wordmark">VYRA</h1>
        <p class="vyra-opening-tagline">Collaborate. Communicate. Create Together.</p>

        <div class="vyra-opening-loader">
          <div class="vyra-opening-track" role="progressbar" aria-label="Preparing VYRA workspace" aria-valuemin="0" aria-valuemax="100">
            <div class="vyra-opening-bar"></div>
          </div>
          <p class="vyra-opening-status" id="vyra-opening-status" aria-live="polite">
            Preparing your workspace...
          </p>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  let appReady = false;
  let timelineComplete = false;
  let skipRequested = false;
  let closingStarted = false;
  let closedDone = false;

  const statusEl = overlay.querySelector('#vyra-opening-status');
  const skipBtn = overlay.querySelector('#vyra-opening-skip');

  const finishTransition = async () => {
    if (closingStarted || closedDone) return;
    if (!appReady) return;
    if (!timelineComplete && !skipRequested) return;

    closingStarted = true;
    document.removeEventListener('keydown', onKeyDown);

    if (statusEl) {
      statusEl.textContent = 'Workspace ready';
    }

    overlay.setAttribute('data-closing', '');

    const animations = typeof overlay.getAnimations === 'function' ? overlay.getAnimations() : [];
    if (animations.length > 0 && !prefersReducedMotion) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 650))
      ]);
    } else {
      await new Promise((resolve) => setTimeout(resolve, prefersReducedMotion ? 120 : 320));
    }

    closedDone = true;
    overlay.remove();
    document.getElementById('main-content')?.focus({ preventScroll: true });
  };

  const triggerSkip = () => {
    skipRequested = true;
    if (statusEl && !appReady) {
      statusEl.textContent = 'Opening workspace...';
    }
    if (appReady) {
      return finishTransition();
    }
    return Promise.resolve();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      triggerSkip();
    }
  };

  skipBtn?.addEventListener('click', triggerSkip);
  document.addEventListener('keydown', onKeyDown);

  const sequenceDuration = prefersReducedMotion ? REDUCED_SEQUENCE_MS : DEFAULT_SEQUENCE_MS;
  setTimeout(() => {
    timelineComplete = true;
    finishTransition();
  }, sequenceDuration);

  return {
    active: true,
    markAppReady: async () => {
      appReady = true;
      if (statusEl) {
        statusEl.textContent = 'Workspace ready';
      }
      await finishTransition();
    },
    skip: triggerSkip
  };
}
