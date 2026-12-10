import { apiRequest } from './core/api.js';
import { startOpeningExperience } from './components/OpeningExperience.js';
import { createRouter } from './core/router.js';
import { setState } from './core/store.js';
import { getSupabaseClient, loadRuntimeConfig } from './core/supabase.js';
import { renderLandingPage } from './pages/LandingPage.js';
import { renderLoginPage } from './pages/LoginPage.js';
import { renderRegisterPage } from './pages/RegisterPage.js';
import { renderForgotPasswordPage } from './pages/ForgotPasswordPage.js';
import { renderResetPasswordPage } from './pages/ResetPasswordPage.js';
import { renderOAuthCallbackPage } from './pages/OAuthCallbackPage.js';
import { renderDashboardPage } from './pages/DashboardPage.js';
import { renderProfilePage } from './pages/ProfilePage.js';
import { renderCreateJoinPage } from './pages/CreateJoinPage.js';
import { renderMeetingRoomPage } from './pages/MeetingRoomPage.js';
import { renderReportPage } from './pages/ReportPage.js';
import { renderHistoryPage } from './pages/HistoryPage.js';
import { renderProjectsPage } from './pages/ProjectsPage.js';
import { renderTeamFlowPage } from './pages/TeamFlowPage.js';
import { renderWalkthroughPage } from './pages/WalkthroughPage.js';

async function bootstrapSession() {
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { data } = await supabase.auth.getSession();
  const session = data?.session || null;
  if (session?.access_token) {
    setState({ session, user: session.user });
    try {
      const me = await apiRequest('/api/auth/me');
      setState({ user: me.user, profile: me.profile });
    } catch {
      // Token may be stale; apiRequest handles 401 signout cleanly
    }
  }

  supabase.auth.onAuthStateChange(async (_event, nextSession) => {
    setState({
      session: nextSession,
      user: nextSession?.user || null
    });
    if (nextSession?.access_token) {
      try {
        const me = await apiRequest('/api/auth/me');
        setState({ user: me.user, profile: me.profile });
      } catch {
        // Ignore transient profile sync issues
      }
    } else {
      setState({ profile: null });
    }
  });
}

async function init() {
  const opening = startOpeningExperience();
  await loadRuntimeConfig();
  await bootstrapSession();
  setState({ ready: true });

  const router = createRouter([
    { pattern: /^\/$/, render: renderLandingPage },
    {
      pattern: /^\/auth$/,
      guestOnly: true,
      render: ({ query, navigate }) =>
        query.get('mode') === 'register'
          ? renderRegisterPage({ query, navigate })
          : renderLoginPage({ query, navigate })
    },
    { pattern: /^\/login$/, guestOnly: true, render: renderLoginPage },
    { pattern: /^\/register$/, guestOnly: true, render: renderRegisterPage },
    { pattern: /^\/forgot-password$/, guestOnly: true, render: renderForgotPasswordPage },
    { pattern: /^\/reset-password$/, render: renderResetPasswordPage },
    { pattern: /^\/auth\/callback$/, render: renderOAuthCallbackPage },
    { pattern: /^\/dashboard$/, protected: true, render: renderDashboardPage },
    { pattern: /^\/meetings$/, protected: true, render: renderCreateJoinPage },
    { pattern: /^\/join$/, protected: true, render: renderCreateJoinPage },
    { pattern: /^\/projects$/, protected: true, render: renderProjectsPage },
    { pattern: /^\/projects\/(?<id>[^/]+)$/, protected: true, render: renderProjectsPage },
    { pattern: /^\/walkthrough$/, protected: true, render: renderWalkthroughPage },
    { pattern: /^\/room\/(?<id>[^/]+)$/, protected: true, render: renderMeetingRoomPage },
    { pattern: /^\/reports\/(?<id>[^/]+)$/, protected: true, render: renderReportPage },
    { pattern: /^\/history$/, protected: true, render: renderHistoryPage },
    { pattern: /^\/teamflow$/, protected: true, render: renderTeamFlowPage },
    { pattern: /^\/profile$/, protected: true, render: renderProfilePage },
    { pattern: /^\/settings$/, protected: true, render: renderProfilePage }
  ]);

  await router.start();
  await opening.markAppReady();
}

init();
