import { icon } from './Icons.js';
import { escapeHtml, getInitials } from '../core/sanitize.js';
import { getState, setState } from '../core/store.js';
import { getSupabaseClient } from '../core/supabase.js';
import { apiRequest } from '../core/api.js';
import { showToast } from '../core/toast.js';

export function renderPublicShell(mainHtml) {
  const { user } = getState();
  return `
    <header class="site-header">
      <div class="site-header-inner">
        <a href="/" class="brand-mark" data-link>
          <span class="brand-emblem">${icon('vyra', 17)}</span>
          <span>VYRA</span>
        </a>
        <nav class="header-nav" aria-label="Primary">
          ${
            user
              ? `<a href="/dashboard" class="btn btn-primary btn-sm" data-link>Open Workspace</a>`
              : `
                <a href="/login" class="btn btn-ghost btn-sm" data-link>Sign in</a>
                <a href="/register" class="btn btn-primary btn-sm" data-link>Create account</a>
              `
          }
        </nav>
      </div>
    </header>
    <main id="main-content" tabindex="-1">
      ${mainHtml}
    </main>
  `;
}

export function renderAppShell(currentPath, mainHtml, navigate) {
  const { profile, user } = getState();
  const displayName = profile?.display_name || user?.email?.split('@')[0] || 'Member';
  const email = profile?.email || user?.email || '';

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', iconName: 'home' },
    { href: '/meetings', label: 'Create / Join', iconName: 'video' },
    { href: '/projects', label: 'Projects & Tasks', iconName: 'folder' },
    { href: '/walkthrough', label: 'Campus Connect AI', iconName: 'compass' },
    { href: '/history', label: 'Meeting History', iconName: 'history' },
    { href: '/teamflow', label: 'TeamFlow AI', iconName: 'layers' },
    { href: '/profile', label: 'Profile & Settings', iconName: 'user' }
  ];

  const html = `
    <div class="app-shell">
      <div class="sidebar-backdrop" id="sidebar-backdrop" aria-hidden="true"></div>
      <aside class="app-sidebar" id="vyra-sidebar" aria-label="Workspace navigation">
        <div class="sidebar-header">
          <a href="/dashboard" class="brand-mark" data-link>
            <span class="brand-emblem">${icon('vyra', 17)}</span>
            <span>VYRA</span>
          </a>
          <button type="button" class="btn-icon sidebar-close-btn" id="sidebar-close" aria-label="Close navigation menu">
            ${icon('x', 16)}
          </button>
        </div>

        <nav class="sidebar-nav" aria-label="Workspace">
          <div class="sidebar-section-label">Workspace</div>
          ${navItems
            .map((item) => {
              const isCurrent =
                currentPath === item.href ||
                (item.href !== '/dashboard' && currentPath.startsWith(item.href));
              return `
                <a
                  href="${item.href}"
                  class="sidebar-link"
                  data-link
                  ${isCurrent ? 'aria-current="page"' : ''}
                >
                  ${icon(item.iconName, 17)}
                  <span>${escapeHtml(item.label)}</span>
                </a>
              `;
            })
            .join('')}
        </nav>

        <div class="sidebar-footer">
          <div class="user-chip">
            <div class="avatar-circle" aria-hidden="true">${escapeHtml(getInitials(displayName))}</div>
            <div style="min-width: 0">
              <div style="font-weight: 600; font-size: 0.86rem; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(displayName)}
              </div>
              <div class="text-muted" style="font-size: 0.76rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(email)}
              </div>
            </div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="logout-btn" style="justify-content: flex-start;">
            ${icon('logout', 16)}
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div class="app-main-wrap">
        <header class="mobile-topbar">
          <button type="button" class="btn-icon" id="sidebar-toggle" aria-label="Open navigation menu" aria-expanded="false" aria-controls="vyra-sidebar">
            ${icon('menu', 18)}
          </button>
          <a href="/dashboard" class="brand-mark" data-link>
            <span class="brand-emblem">${icon('vyra', 16)}</span>
            <span>VYRA</span>
          </a>
          <a href="/meetings" class="btn btn-primary btn-sm" data-link>Meet</a>
        </header>
        <main id="main-content" class="app-main" tabindex="-1">
          ${mainHtml}
        </main>
      </div>
    </div>
  `;

  return {
    html,
    bind: () => {
      const logoutBtn = document.getElementById('logout-btn');
      logoutBtn?.addEventListener('click', async () => {
        logoutBtn.disabled = true;
        try {
          await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
          const supabase = getSupabaseClient();
          if (supabase) await supabase.auth.signOut().catch(() => {});
          setState({ session: null, user: null, profile: null });
          showToast('Signed out of VYRA.', 'success');
          navigate('/login');
        } finally {
          logoutBtn.disabled = false;
        }
      });

      const toggleBtn = document.getElementById('sidebar-toggle');
      const closeBtn = document.getElementById('sidebar-close');
      const backdrop = document.getElementById('sidebar-backdrop');
      const sidebar = document.getElementById('vyra-sidebar');

      const setDrawerOpen = (open) => {
        sidebar?.classList.toggle('is-open', open);
        backdrop?.classList.toggle('is-open', open);
        toggleBtn?.setAttribute('aria-expanded', String(open));
      };

      toggleBtn?.addEventListener('click', () => {
        const nextOpen = !sidebar?.classList.contains('is-open');
        setDrawerOpen(nextOpen);
      });
      closeBtn?.addEventListener('click', () => setDrawerOpen(false));
      backdrop?.addEventListener('click', () => setDrawerOpen(false));
      sidebar?.querySelectorAll('a[data-link]').forEach((link) => {
        link.addEventListener('click', () => setDrawerOpen(false));
      });
    }
  };
}
