import React, { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  UserSearch,
  Kanban,
  CheckCircle2,
  Sparkles,
  BarChart3,
  Settings,
  LogOut,
  Zap,
  Menu,
  X,
} from 'lucide-react';
import { getInitials } from '../utils/format';

const NAV_ITEMS = [
  { id: 'dashboard', path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'customers', path: '/customers', label: 'Customers', icon: Users },
  { id: 'leads', path: '/leads', label: 'Leads', icon: UserSearch },
  { id: 'pipeline', path: '/pipeline', label: 'Sales Pipeline', icon: Kanban },
  { id: 'follow-ups', path: '/follow-ups', label: 'Follow-ups', icon: CheckCircle2, hasBadge: true },
  { id: 'ai-assistant', path: '/ai-assistant', label: 'AI Assistant', icon: Sparkles },
  { id: 'reports', path: '/reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', path: '/settings', label: 'Settings', icon: Settings },
];

export function Layout({ user, onLogout, pendingFollowUpsCount = 0, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-surface text-on-surface">
      {/* Mobile / Tablet Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-surface-container-lowest border-b border-outline-variant/60">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={sidebarOpen}
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
          <Link
            to="/dashboard"
            onClick={closeSidebar}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-lg bg-primary text-on-primary inline-flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="font-headline text-lg font-semibold text-on-surface">SmartFlow</span>
          </Link>
        </div>
        <Link
          to="/settings"
          onClick={closeSidebar}
          aria-label="Open settings"
          className="w-9 h-9 rounded-full bg-primary text-on-primary inline-flex items-center justify-center text-xs font-headline font-semibold shrink-0"
        >
          {getInitials(user?.fullName)}
        </Link>
      </header>

      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-on-surface/40 lg:hidden"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}

      {/* Persistent Sidebar Navigation */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 bg-surface-container-lowest border-r border-outline-variant/60 flex flex-col justify-between min-h-screen transform transition-transform duration-200 ease-out lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col gap-6 p-4 overflow-y-auto">
          {/* Brand Header */}
          <div className="flex items-center justify-between px-2 pt-1">
            <Link
              to="/dashboard"
              onClick={closeSidebar}
              className="flex items-center gap-2.5 text-left"
            >
              <span className="w-9 h-9 rounded-lg bg-primary text-on-primary inline-flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="flex flex-col">
                <span className="font-headline text-lg font-semibold text-on-surface leading-tight whitespace-nowrap">
                  SmartFlow
                </span>
                <span className="text-xs text-on-surface-variant whitespace-nowrap">
                  CRM &amp; Automation
                </span>
              </div>
            </Link>
            <button
              type="button"
              onClick={closeSidebar}
              aria-label="Close navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Primary Navigation Links */}
          <nav className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  onClick={closeSidebar}
                  className={({ isActive }) =>
                    `flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-surface-variant/75 text-primary'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.hasBadge && pendingFollowUpsCount > 0 && (
                    <span className="inline-flex items-center justify-center min-w-6 h-5 px-1.5 rounded-md bg-secondary-container text-on-secondary-container text-xs font-medium tabular-nums">
                      {pendingFollowUpsCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer: Workspace & User */}
        <div className="p-4 border-t border-outline-variant/60 flex items-center justify-between gap-2 shrink-0">
          <Link
            to="/settings"
            onClick={closeSidebar}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity"
          >
            <div className="w-9 h-9 rounded-full bg-primary text-on-primary inline-flex items-center justify-center shrink-0 font-headline text-sm font-semibold">
              {getInitials(user?.fullName)}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-medium text-on-surface truncate">
                {user?.fullName || 'Account'}
              </span>
              <span className="text-xs text-on-surface-variant truncate">
                {user?.workspace?.name || 'Workspace'}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors shrink-0"
          >
            <LogOut className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0">
        <div className="max-w-[1440px] mx-auto p-4 md:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
