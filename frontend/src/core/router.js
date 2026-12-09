import { renderAppShell, renderPublicShell } from '../components/Layout.js';
import { getState } from './store.js';

export function createRouter(routes) {
  let currentCleanup = null;

  function matchRoute(pathname) {
    for (const route of routes) {
      const match = pathname.match(route.pattern);
      if (match) {
        return { route, params: match.groups || {} };
      }
    }
    return null;
  }

  async function navigate(targetUrl, { replace = false } = {}) {
    const url = new URL(targetUrl, window.location.origin);
    if (replace) {
      window.history.replaceState({}, '', url.pathname + url.search);
    } else if (url.pathname + url.search !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', url.pathname + url.search);
    }
    await renderCurrentRoute();
  }

  async function renderCurrentRoute() {
    if (typeof currentCleanup === 'function') {
      try {
        currentCleanup();
      } catch {
        // Ignore route cleanup errors
      }
      currentCleanup = null;
    }

    const pathname = window.location.pathname || '/';
    const query = new URLSearchParams(window.location.search);
    const matched = matchRoute(pathname);

    if (!matched) {
      return navigate('/', { replace: true });
    }

    const { route, params } = matched;
    const { user } = getState();

    if (route.protected && !user) {
      const redirect = encodeURIComponent(pathname + window.location.search);
      return navigate(`/login?redirect=${redirect}`, { replace: true });
    }

    if (route.guestOnly && user) {
      return navigate('/dashboard', { replace: true });
    }

    const view = route.render({ params, query, navigate });
    document.title = view.title || 'VYRA — Meet. Collaborate. Execute.';

    const appRoot = document.getElementById('app');
    if (!appRoot) return;

    if (view.shell === 'raw') {
      appRoot.innerHTML = view.html;
    } else if (view.shell === 'app') {
      const shell = renderAppShell(pathname, view.html, navigate);
      appRoot.innerHTML = shell.html;
      shell.bind();
    } else {
      appRoot.innerHTML = renderPublicShell(view.html, navigate);
    }

    const maybeCleanup = await view.mount?.();
    if (typeof maybeCleanup === 'function') {
      currentCleanup = maybeCleanup;
    }

    const mainEl = document.getElementById('main-content');
    mainEl?.focus({ preventScroll: true });
  }

  function start() {
    document.addEventListener('click', (e) => {
      const anchor = e.target.closest('a[data-link]');
      if (!anchor) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || anchor.target === '_blank') return;
      e.preventDefault();
      navigate(anchor.getAttribute('href'));
    });

    window.addEventListener('popstate', () => {
      renderCurrentRoute();
    });

    return renderCurrentRoute();
  }

  return { navigate, start, renderCurrentRoute };
}
