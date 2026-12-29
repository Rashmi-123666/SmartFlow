import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { api, setAuthToken } from '../services/api';
import { getInitials } from '../utils/format';

export function SettingsPage({ user, onUserUpdated }) {
  const [feedback, setFeedback] = useState(null);

  const [profile, setProfile] = useState({
    fullName: user?.fullName || '',
    email: user?.email || '',
    roleTitle: user?.roleTitle || '',
    phone: user?.phone || '',
  });

  const [business, setBusiness] = useState({
    name: user?.workspace?.name || '',
    industry: user?.workspace?.industry || 'Digital Agency & Consulting',
    currency: user?.workspace?.currency || 'USD',
    timezone: user?.workspace?.timezone || 'America/Los_Angeles',
  });

  const [preferences, setPreferences] = useState({
    workspaceSlug: user?.workspace?.slug || '',
    defaultLandingView: user?.workspace?.defaultLandingView || 'dashboard',
    notifyOverdue: user?.workspace?.notifyOverdue ?? true,
    notifyNewLead: user?.workspace?.notifyNewLead ?? true,
    notifyWeeklyDigest: user?.workspace?.notifyWeeklyDigest ?? false,
  });

  const [pw, setPw] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const [savingSection, setSavingSection] = useState('');

  useEffect(() => {
    api
      .get('/api/settings')
      .then((res) => {
        if (res.profile) setProfile(res.profile);
        if (res.business) setBusiness(res.business);
        if (res.preferences) setPreferences(res.preferences);
      })
      .catch(() => {});
  }, []);

  const showBanner = (type, text) => {
    setFeedback({ type, text });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingSection('profile');
    try {
      const res = await api.put('/api/settings/profile', profile);
      showBanner('success', res.message);
      if (onUserUpdated) {
        onUserUpdated({
          ...user,
          fullName: res.profile.fullName,
          email: res.profile.email,
          roleTitle: res.profile.roleTitle,
          phone: res.profile.phone,
        });
      }
    } catch (err) {
      showBanner('error', err.message);
    } finally {
      setSavingSection('');
    }
  };

  const handleSaveBusiness = async (e) => {
    e.preventDefault();
    setSavingSection('business');
    try {
      const res = await api.put('/api/settings/business', business);
      showBanner('success', res.message);
      if (onUserUpdated) {
        onUserUpdated({
          ...user,
          workspace: { ...user.workspace, ...res.business },
        });
      }
    } catch (err) {
      showBanner('error', err.message);
    } finally {
      setSavingSection('');
    }
  };

  const handleSavePreferences = async (e) => {
    e.preventDefault();
    setSavingSection('preferences');
    try {
      const res = await api.put('/api/settings/preferences', preferences);
      showBanner('success', res.message);
      if (onUserUpdated) {
        onUserUpdated({
          ...user,
          workspace: { ...user.workspace, ...res.preferences },
        });
      }
    } catch (err) {
      showBanner('error', err.message);
    } finally {
      setSavingSection('');
    }
  };

  const handleSavePassword = async (e) => {
    e.preventDefault();
    if (pw.newPassword.length < 8) {
      showBanner('error', 'New password must be at least 8 characters long.');
      return;
    }
    if (pw.newPassword.length > 72) {
      showBanner('error', 'New password must be 72 characters or fewer.');
      return;
    }
    if (pw.newPassword !== pw.confirmPassword) {
      showBanner('error', 'New password and confirmation do not match.');
      return;
    }
    setSavingSection('password');
    try {
      const res = await api.put('/api/settings/password', {
        currentPassword: pw.currentPassword,
        newPassword: pw.newPassword,
      });
      if (res.token) {
        setAuthToken(res.token);
      }
      setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showBanner('success', res.message);
    } catch (err) {
      showBanner('error', err.message);
    } finally {
      setSavingSection('');
    }
  };

  return (
    <div className="max-w-4xl flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface">Settings</h1>
        <p className="text-sm text-on-surface-variant">
          Manage your personal profile, business details, security, and notification preferences.
        </p>
      </header>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl flex items-center justify-between gap-3 text-sm ${
            feedback.type === 'error'
              ? 'bg-error-container text-on-error-container'
              : 'bg-success-container text-on-success-container'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'error' ? (
              <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            )}
            <p>{feedback.text}</p>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:opacity-75"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 1. User Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4"
      >
        <header className="flex items-center gap-4 border-b border-outline-variant/40 pb-4">
          <div className="w-12 h-12 rounded-full bg-primary text-on-primary inline-flex items-center justify-center font-headline text-lg font-semibold shrink-0">
            {getInitials(profile.fullName)}
          </div>
          <div>
            <h2 className="font-headline text-lg font-semibold text-on-surface">User profile</h2>
            <p className="text-xs text-on-surface-variant">Your personal account identity in SmartFlow.</p>
          </div>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Full name</span>
            <input
              type="text"
              required
              value={profile.fullName}
              onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Email address</span>
            <input
              type="email"
              required
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Role</span>
            <input
              type="text"
              value={profile.roleTitle}
              onChange={(e) => setProfile({ ...profile, roleTitle: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Phone number</span>
            <input
              type="tel"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
              placeholder="(415) 555-0108"
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface font-mono text-sm focus:border-primary"
            />
          </label>
        </div>

        <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
          <button
            type="submit"
            disabled={savingSection === 'profile'}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
          >
            {savingSection === 'profile' ? 'Saving...' : 'Save profile'}
          </button>
        </footer>
      </form>

      {/* 2. Business Information */}
      <form
        onSubmit={handleSaveBusiness}
        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4"
      >
        <header className="border-b border-outline-variant/40 pb-3">
          <h2 className="font-headline text-lg font-semibold text-on-surface">Business information</h2>
          <p className="text-xs text-on-surface-variant">Company details used in AI email drafts and reports.</p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Business name</span>
            <input
              type="text"
              required
              value={business.name}
              onChange={(e) => setBusiness({ ...business, name: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Industry</span>
            <select
              value={business.industry}
              onChange={(e) => setBusiness({ ...business, industry: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            >
              <option>Digital Agency &amp; Consulting</option>
              <option>IT &amp; Managed Services</option>
              <option>Retail &amp; E-commerce</option>
              <option>Professional Services</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Default currency</span>
            <select
              value={business.currency}
              onChange={(e) => setBusiness({ ...business, currency: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            >
              <option value="USD">USD ($)</option>
              <option value="INR">INR (₹)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Timezone</span>
            <select
              value={business.timezone}
              onChange={(e) => setBusiness({ ...business, timezone: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            >
              <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
              <option value="America/New_York">America/New_York (EST)</option>
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="UTC">UTC</option>
            </select>
          </label>
        </div>

        <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
          <button
            type="submit"
            disabled={savingSection === 'business'}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
          >
            {savingSection === 'business' ? 'Saving...' : 'Save business info'}
          </button>
        </footer>
      </form>

      {/* 3. Preferences */}
      <form
        onSubmit={handleSavePreferences}
        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4"
      >
        <header className="border-b border-outline-variant/40 pb-3">
          <h2 className="font-headline text-lg font-semibold text-on-surface">
            Account &amp; notification preferences
          </h2>
          <p className="text-xs text-on-surface-variant">
            Configure workspace defaults and save notification preferences (email delivery is not connected yet).
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Workspace ID</span>
            <input
              type="text"
              readOnly
              value={preferences.workspaceSlug}
              className="px-3 py-2 rounded-lg bg-surface-container border border-outline-variant text-on-surface-variant font-mono text-sm"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Default landing view</span>
            <select
              value={preferences.defaultLandingView}
              onChange={(e) => setPreferences({ ...preferences, defaultLandingView: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            >
              <option value="dashboard">Dashboard</option>
              <option value="pipeline">Sales Pipeline</option>
              <option value="follow-ups">Follow-up Management</option>
            </select>
          </label>
        </div>

        <div className="flex flex-col gap-3 pt-1">
          <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-surface-container-low border border-outline-variant/40">
            <div>
              <p className="text-sm font-semibold text-on-surface">Overdue follow-up alerts</p>
              <p className="text-xs text-on-surface-variant">
                Receive an email reminder when a follow-up task passes its due time.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.notifyOverdue}
              onChange={(e) => setPreferences({ ...preferences, notifyOverdue: e.target.checked })}
              className="w-4 h-4 rounded-sm accent-primary shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-surface-container-low border border-outline-variant/40">
            <div>
              <p className="text-sm font-semibold text-on-surface">New lead notifications</p>
              <p className="text-xs text-on-surface-variant">
                Notify immediately when a new lead is added via website form.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.notifyNewLead}
              onChange={(e) => setPreferences({ ...preferences, notifyNewLead: e.target.checked })}
              className="w-4 h-4 rounded-sm accent-primary shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 p-3 rounded-lg bg-surface-container-low border border-outline-variant/40">
            <div>
              <p className="text-sm font-semibold text-on-surface">Weekly performance digest</p>
              <p className="text-xs text-on-surface-variant">
                Summary of closed-won deals and conversion rate every Monday morning.
              </p>
            </div>
            <input
              type="checkbox"
              checked={preferences.notifyWeeklyDigest}
              onChange={(e) => setPreferences({ ...preferences, notifyWeeklyDigest: e.target.checked })}
              className="w-4 h-4 rounded-sm accent-primary shrink-0"
            />
          </label>
        </div>

        <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
          <button
            type="submit"
            disabled={savingSection === 'preferences'}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
          >
            {savingSection === 'preferences' ? 'Saving...' : 'Save preferences'}
          </button>
        </footer>
      </form>

      {/* 4. Change Password */}
      <form
        onSubmit={handleSavePassword}
        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4"
      >
        <header className="border-b border-outline-variant/40 pb-3">
          <h2 className="font-headline text-lg font-semibold text-on-surface">Change password</h2>
          <p className="text-xs text-on-surface-variant">
            Update your account password (8–72 characters). Other active sessions will be signed out.
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Current password</span>
            <input
              type="password"
              required
              value={pw.currentPassword}
              onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
              placeholder="••••••••"
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">New password</span>
            <input
              type="password"
              required
              minLength={8}
              value={pw.newPassword}
              onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
              placeholder="Minimum 8 chars"
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface">Confirm new password</span>
            <input
              type="password"
              required
              value={pw.confirmPassword}
              onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })}
              placeholder="Repeat new password"
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
        </div>

        <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
          <button
            type="submit"
            disabled={savingSection === 'password'}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
          >
            {savingSection === 'password' ? 'Updating...' : 'Update password'}
          </button>
        </footer>
      </form>
    </div>
  );
}
