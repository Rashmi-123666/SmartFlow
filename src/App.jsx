import React, { Suspense, lazy, useEffect, useState, useCallback } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api, clearAuthToken } from './services/api';
import { Layout } from './components/Layout';

const AuthPage = lazy(() =>
  import('./pages/AuthPage').then((m) => ({ default: m.AuthPage }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const CustomersPage = lazy(() =>
  import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage }))
);
const LeadsPage = lazy(() =>
  import('./pages/LeadsPage').then((m) => ({ default: m.LeadsPage }))
);
const PipelinePage = lazy(() =>
  import('./pages/PipelinePage').then((m) => ({ default: m.PipelinePage }))
);
const FollowUpsPage = lazy(() =>
  import('./pages/FollowUpsPage').then((m) => ({ default: m.FollowUpsPage }))
);
const AiAssistantPage = lazy(() =>
  import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function AuthRouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen flex items-center justify-center bg-surface text-on-surface-variant text-sm"
    >
      <div className="flex items-center gap-2.5">
        <span
          className="w-4 h-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin"
          aria-hidden="true"
        />
        <span>Loading SmartFlow...</span>
      </div>
    </div>
  );
}

function PageRouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-6"
    >
      <span className="sr-only">Loading page...</span>
      <div className="flex flex-col gap-2">
        <div className="h-8 w-56 rounded-lg bg-surface-container animate-pulse" />
        <div className="h-4 w-80 max-w-full rounded bg-surface-container-low animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="h-28 rounded-xl bg-surface-container-lowest border border-outline-variant/60 animate-pulse" />
        <div className="h-28 rounded-xl bg-surface-container-lowest border border-outline-variant/60 animate-pulse" />
        <div className="h-28 rounded-xl bg-surface-container-lowest border border-outline-variant/60 animate-pulse" />
      </div>
      <div className="h-64 rounded-xl bg-surface-container-lowest border border-outline-variant/60 animate-pulse" />
    </div>
  );
}

export const PAGE_PATHS = {
  dashboard: '/dashboard',
  customers: '/customers',
  leads: '/leads',
  pipeline: '/pipeline',
  'follow-ups': '/follow-ups',
  'ai-assistant': '/ai-assistant',
  reports: '/reports',
  settings: '/settings',
};

const AUTH_MODE_PATHS = {
  login: '/login',
  register: '/register',
  forgot: '/forgot-password',
};

const VALID_LANDING_PATHS = new Set(['/dashboard', '/pipeline', '/follow-ups']);

export function getLandingPath(user) {
  const view = user?.workspace?.defaultLandingView || 'dashboard';
  const candidate = PAGE_PATHS[view] || '/dashboard';
  return VALID_LANDING_PATHS.has(candidate) ? candidate : '/dashboard';
}

function getSafeRedirectPath(location, fallbackPath) {
  const from = location?.state?.from;
  if (!from || typeof from.pathname !== 'string') return fallbackPath;
  const candidate = `${from.pathname}${from.search || ''}`;
  // Allow only internal relative paths that are not auth screens
  if (!candidate.startsWith('/') || candidate.startsWith('//')) return fallbackPath;
  if (
    from.pathname === '/login' ||
    from.pathname === '/register' ||
    from.pathname === '/forgot-password'
  ) {
    return fallbackPath;
  }
  return candidate;
}

function RequireAuth({ user, children }) {
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  return children;
}

function RedirectIfAuthenticated({ user, children }) {
  const location = useLocation();
  if (user) {
    const target = getSafeRedirectPath(location, getLandingPath(user));
    return <Navigate to={target} replace />;
  }
  return children;
}

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  const [pendingFollowUpsCount, setPendingFollowUpsCount] = useState(0);
  const [leadSearchSeed, setLeadSearchSeed] = useState('');
  const [addLeadTrigger, setAddLeadTrigger] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    api
      .get('/api/auth/me')
      .then((res) => {
        if (res?.user) {
          setUser(res.user);
        }
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  const refreshBadge = useCallback(async () => {
    try {
      const res = await api.get('/api/follow-ups');
      const items = res.followUps || [];
      setPendingFollowUpsCount(items.filter((f) => !f.completed).length);
    } catch {
      // Ignore badge refresh failures
    }
  }, []);

  useEffect(() => {
    if (user) {
      refreshBadge();
    }
  }, [user, refreshBadge]);

  const handleAuthenticated = (authenticatedUser) => {
    const target = getSafeRedirectPath(location, getLandingPath(authenticatedUser));
    setUser(authenticatedUser);
    navigate(target, { replace: true });
  };

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore logout network error
    }
    clearAuthToken();
    setUser(null);
    setPendingFollowUpsCount(0);
    setLeadSearchSeed('');
    setAddLeadTrigger(0);
    navigate('/login', { replace: true });
  };

  const handleNavigate = (pageId, searchSeed = '') => {
    const targetPath = PAGE_PATHS[pageId] || '/dashboard';
    if (pageId === 'leads') {
      setLeadSearchSeed(searchSeed || '');
    }
    navigate(targetPath);
  };

  const handleOpenAddLead = () => {
    setLeadSearchSeed('');
    setAddLeadTrigger((c) => c + 1);
    navigate('/leads');
  };

  const handleAuthModeChange = (nextMode) => {
    const nextPath = AUTH_MODE_PATHS[nextMode] || '/login';
    if (location.pathname !== nextPath) {
      navigate(nextPath, { state: location.state });
    }
  };

  if (!authChecked) {
    return <AuthRouteFallback />;
  }

  return (
    <Routes>
      {/* Public Auth Routes */}
      <Route
        path="/login"
        element={
          <RedirectIfAuthenticated user={user}>
            <Suspense fallback={<AuthRouteFallback />}>
              <AuthPage
                initialMode="login"
                onModeChange={handleAuthModeChange}
                onAuthenticated={handleAuthenticated}
              />
            </Suspense>
          </RedirectIfAuthenticated>
        }
      />
      <Route
        path="/register"
        element={
          <RedirectIfAuthenticated user={user}>
            <Suspense fallback={<AuthRouteFallback />}>
              <AuthPage
                initialMode="register"
                onModeChange={handleAuthModeChange}
                onAuthenticated={handleAuthenticated}
              />
            </Suspense>
          </RedirectIfAuthenticated>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <RedirectIfAuthenticated user={user}>
            <Suspense fallback={<AuthRouteFallback />}>
              <AuthPage
                initialMode="forgot"
                onModeChange={handleAuthModeChange}
                onAuthenticated={handleAuthenticated}
              />
            </Suspense>
          </RedirectIfAuthenticated>
        }
      />

      {/* Protected CRM Routes */}
      <Route
        element={
          <RequireAuth user={user}>
            <Layout
              user={user}
              onLogout={handleLogout}
              pendingFollowUpsCount={pendingFollowUpsCount}
            >
              <Suspense fallback={<PageRouteFallback />}>
                <Outlet />
              </Suspense>
            </Layout>
          </RequireAuth>
        }
      >
        <Route
          path="/dashboard"
          element={
            <DashboardPage
              user={user}
              onNavigate={handleNavigate}
              onOpenAddLead={handleOpenAddLead}
              onFollowUpsChanged={setPendingFollowUpsCount}
            />
          }
        />
        <Route path="/customers" element={<CustomersPage user={user} />} />
        <Route
          path="/leads"
          element={
            <LeadsPage
              user={user}
              initialSearch={leadSearchSeed}
              openAddTrigger={addLeadTrigger}
              onConsumeAddTrigger={() => setAddLeadTrigger(0)}
            />
          }
        />
        <Route path="/pipeline" element={<PipelinePage user={user} />} />
        <Route
          path="/follow-ups"
          element={<FollowUpsPage user={user} onFollowUpsChanged={setPendingFollowUpsCount} />}
        />
        <Route path="/ai-assistant" element={<AiAssistantPage user={user} />} />
        <Route path="/reports" element={<ReportsPage user={user} />} />
        <Route path="/settings" element={<SettingsPage user={user} onUserUpdated={setUser} />} />
      </Route>

      {/* Root & Unknown Fallback */}
      <Route
        path="/"
        element={<Navigate to={user ? getLandingPath(user) : '/login'} replace />}
      />
      <Route
        path="*"
        element={<Navigate to={user ? getLandingPath(user) : '/login'} replace />}
      />
    </Routes>
  );
}
