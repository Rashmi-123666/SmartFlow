import React, { useEffect, useState } from 'react';
import { Zap, Eye, EyeOff, AlertCircle, CheckCircle2 } from 'lucide-react';
import { api, setAuthToken } from '../services/api';

export function AuthPage({ onAuthenticated, initialMode = 'login', onModeChange }) {
  const [mode, setMode] = useState(initialMode); // 'login' | 'register' | 'forgot'
  const [feedback, setFeedback] = useState(null); // { type: 'error' | 'success', text: string }
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setFeedback(null);
  }, [initialMode]);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regCompany, setRegCompany] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [regSeedSample, setRegSeedSample] = useState(true);
  const [showRegPw, setShowRegPw] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // Forgot password field
  const [forgotEmail, setForgotEmail] = useState('');

  const switchMode = (nextMode) => {
    setFeedback(null);
    setMode(nextMode);
    if (onModeChange) {
      onModeChange(nextMode);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setFeedback(null);
    if (!loginEmail.trim() || !loginEmail.includes('@')) {
      setFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (!loginPassword) {
      setFeedback({ type: 'error', text: 'Please enter your password.' });
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/login', {
        email: loginEmail.trim(),
        password: loginPassword,
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setFeedback(null);
    if (!regName.trim()) {
      setFeedback({ type: 'error', text: 'Please enter your full name.' });
      return;
    }
    if (!regEmail.trim() || !regEmail.includes('@')) {
      setFeedback({ type: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (regPassword.length < 8) {
      setFeedback({ type: 'error', text: 'Password must be at least 8 characters long.' });
      return;
    }
    if (regPassword.length > 72) {
      setFeedback({ type: 'error', text: 'Password must be 72 characters or fewer.' });
      return;
    }
    if (regPassword !== regConfirm) {
      setFeedback({ type: 'error', text: 'Passwords do not match. Please re-enter.' });
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/register', {
        fullName: regName.trim(),
        companyName: regCompany.trim() || 'My Workspace',
        email: regEmail.trim(),
        password: regPassword,
        seedSampleData: regSeedSample,
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e) => {
    e.preventDefault();
    setFeedback(null);
    if (!forgotEmail.trim() || !forgotEmail.includes('@')) {
      setFeedback({ type: 'error', text: 'Please enter the email address associated with your account.' });
      return;
    }
    setLoading(true);
    try {
      const data = await api.post('/api/auth/forgot-password', { email: forgotEmail.trim() });
      setFeedback({ type: 'success', text: data.message });
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-4 md:p-6 bg-surface">
      <div className="w-full max-w-md flex flex-col gap-6">
        {/* Brand Mark */}
        <header className="flex flex-col items-center text-center gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-lg bg-primary text-on-primary inline-flex items-center justify-center shadow-sm">
              <Zap className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="font-headline text-[22px] leading-7 font-semibold text-on-surface">
              SmartFlow
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">CRM &amp; Business Automation for Small Teams</p>
        </header>

        {/* Auth Card */}
        <section className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4">
          {/* View Switcher Tabs */}
          {mode !== 'forgot' && (
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-container-low border border-outline-variant/40"
              role="tablist"
              aria-label="Authentication mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'login'
                    ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                  mode === 'register'
                    ? 'bg-surface-container-lowest text-on-surface shadow-sm'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          {/* Feedback Banner */}
          {feedback && (
            <div
              role="alert"
              className={`p-3 rounded-lg flex items-start gap-2.5 text-xs ${
                feedback.type === 'error'
                  ? 'bg-error-container text-on-error-container'
                  : 'bg-success-container text-on-success-container'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <p>{feedback.text}</p>
            </div>
          )}

          {/* 1. LOGIN FORM */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} noValidate className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h1 className="font-headline text-[22px] leading-7 font-semibold text-on-surface">
                  Welcome back
                </h1>
                <p className="text-xs text-on-surface-variant">
                  Sign in to manage your customers, leads, and follow-ups.
                </p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface">Email address</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="aarav@northstardigital.co"
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-medium text-on-surface">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input
                    id="login-password"
                    type={showLoginPw ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-3 pr-10 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPw((v) => !v)}
                    aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 text-on-surface-variant hover:text-on-surface p-1"
                  >
                    {showLoginPw ? (
                      <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors disabled:opacity-60"
              >
                {loading ? 'Signing in...' : 'Sign in'}
              </button>

              <p className="text-center text-xs text-on-surface-variant">
                New to SmartFlow?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-medium text-primary hover:underline"
                >
                  Create an account
                </button>
              </p>
            </form>
          )}

          {/* 2. REGISTRATION FORM */}
          {mode === 'register' && (
            <form onSubmit={handleRegister} noValidate className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h1 className="font-headline text-[22px] leading-7 font-semibold text-on-surface">
                  Create your account
                </h1>
                <p className="text-xs text-on-surface-variant">
                  Create your isolated business workspace to manage customers, leads, and deals.
                </p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface">Full name</span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Aarav Patel"
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface">Business name</span>
                <input
                  type="text"
                  value={regCompany}
                  onChange={(e) => setRegCompany(e.target.value)}
                  placeholder="Northstar Digital"
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface">Email address</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="aarav@northstardigital.co"
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="reg-password" className="text-xs font-medium text-on-surface">
                  Password
                </label>
                <div className="relative flex items-center">
                  <input
                    id="reg-password"
                    type={showRegPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full pl-3 pr-10 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPw((v) => !v)}
                    aria-label={showRegPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 text-on-surface-variant hover:text-on-surface p-1"
                  >
                    {showRegPw ? (
                      <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="reg-confirm" className="text-xs font-medium text-on-surface">
                  Confirm password
                </label>
                <div className="relative flex items-center">
                  <input
                    id="reg-confirm"
                    type={showRegConfirm ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full pl-3 pr-10 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirm((v) => !v)}
                    aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2.5 text-on-surface-variant hover:text-on-surface p-1"
                  >
                    {showRegConfirm ? (
                      <EyeOff className="w-[18px] h-[18px]" aria-hidden="true" />
                    ) : (
                      <Eye className="w-[18px] h-[18px]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-on-surface-variant">
                <input
                  type="checkbox"
                  checked={regSeedSample}
                  onChange={(e) => setRegSeedSample(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded-sm accent-primary shrink-0"
                />
                <span>Pre-load sample CRM records so you can explore the dashboard and pipeline immediately.</span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors disabled:opacity-60"
              >
                {loading ? 'Creating account...' : 'Create account'}
              </button>

              <p className="text-center text-xs text-on-surface-variant">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-medium text-primary hover:underline"
                >
                  Sign in
                </button>
              </p>
            </form>
          )}

          {/* 3. FORGOT PASSWORD FORM */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgot} noValidate className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <h1 className="font-headline text-[22px] leading-7 font-semibold text-on-surface">
                  Reset your password
                </h1>
                <p className="text-xs text-on-surface-variant">
                  Automated password reset emails are not configured yet. If you are signed in, update your password under Settings.
                </p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-on-surface">Email address</span>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="aarav@northstardigital.co"
                  className="w-full px-3 py-2.5 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
                />
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors disabled:opacity-60"
              >
                {loading ? 'Sending...' : 'Send reset link'}
              </button>

              <p className="text-center text-xs text-on-surface-variant">
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-medium text-primary hover:underline"
                >
                  Back to sign in
                </button>
              </p>
            </form>
          )}
        </section>

        <footer className="text-center text-xs text-on-surface-variant">
          SmartFlow CRM · React + Express + MySQL/TiDB Relational Architecture
        </footer>
      </div>
    </main>
  );
}
