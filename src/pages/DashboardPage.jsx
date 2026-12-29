import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  Plus,
  Users,
  UserSearch,
  Kanban,
  BadgeCheck,
  CalendarClock,
  Wallet,
  CheckCircle2,
  Sparkles,
  UserPlus,
  FileText,
} from 'lucide-react';
import { api } from '../services/api';
import { formatCurrency, formatCompactCurrency, formatRelativeTime } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';

const STAGE_BAR_COLORS = {
  New: 'bg-info',
  Contacted: 'bg-primary-container',
  Interested: 'bg-warning',
  Converted: 'bg-success',
  Lost: 'bg-error',
};

function ActivityIcon({ type }) {
  if (type === 'deal_won') {
    return (
      <span className="w-8 h-8 rounded-lg bg-success-container text-on-success-container inline-flex items-center justify-center shrink-0 mt-0.5">
        <CheckCircle2 className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  if (type === 'ai_draft') {
    return (
      <span className="w-8 h-8 rounded-lg bg-secondary-container text-on-secondary-container inline-flex items-center justify-center shrink-0 mt-0.5">
        <Sparkles className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  if (type === 'lead_added' || type === 'customer_added') {
    return (
      <span className="w-8 h-8 rounded-lg bg-info-container text-on-info-container inline-flex items-center justify-center shrink-0 mt-0.5">
        <UserPlus className="w-[18px] h-[18px]" aria-hidden="true" />
      </span>
    );
  }
  return (
    <span className="w-8 h-8 rounded-lg bg-surface-variant text-primary inline-flex items-center justify-center shrink-0 mt-0.5">
      <FileText className="w-[18px] h-[18px]" aria-hidden="true" />
    </span>
  );
}

export function DashboardPage({ user, onNavigate, onOpenAddLead, onFollowUpsChanged }) {
  const [range, setRange] = useState('6m');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const currency = user?.workspace?.currency || 'USD';
  const businessName = user?.workspace?.name || 'SmartFlow';

  const loadDashboard = useCallback(
    async (selectedRange) => {
      setLoading(true);
      setError('');
      try {
        const res = await api.get(`/api/dashboard?range=${encodeURIComponent(selectedRange)}`);
        setData(res);
        if (onFollowUpsChanged) onFollowUpsChanged(res.kpis.pendingFollowUps);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [onFollowUpsChanged]
  );

  useEffect(() => {
    loadDashboard(range);
  }, [range, loadDashboard]);

  const handleToggleFollowUp = async (item) => {
    try {
      await api.patch(`/api/follow-ups/${item.id}/toggle`, { completed: !item.completed });
      await loadDashboard(range);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      onNavigate('leads', searchQuery.trim());
    }
  };

  if (loading && !data) {
    return (
      <div className="flex flex-col gap-6">
        <div className="h-14 w-72 bg-surface-container rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-32 bg-surface-container-lowest border border-outline-variant/60 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {
    totalCustomers: 0,
    totalLeads: 0,
    newLeadsCount: 0,
    activeDeals: 0,
    activeDealsValue: 0,
    weightedPipelineValue: 0,
    convertedLeads: 0,
    conversionRate: 0,
    pendingFollowUps: 0,
    overdueFollowUps: 0,
    monthlyRevenue: 0,
    periodRevenue: 0,
    periodRevenue6m: 0,
    deltas: {},
  };

  const monthly = data?.monthlyPerformance || [];
  const totalChartRevenue = monthly.reduce((sum, m) => sum + Number(m.revenue || 0), 0);
  const maxChartVal = Math.max(1000, ...monthly.map((m) => Number(m.revenue || 0)));
  const yTicks = [maxChartVal, maxChartVal * 0.75, maxChartVal * 0.5, maxChartVal * 0.25, 0];

  const getDeltaBadgeClass = (direction) => {
    if (direction === 'up') return 'bg-success-container text-on-success-container';
    if (direction === 'down') return 'bg-error-container text-on-error-container';
    return 'bg-surface-container text-on-surface-variant';
  };

  const renderDeltaBadge = (deltaObj, suffix = 'MoM') => {
    if (!deltaObj?.label) {
      return (
        <span className="text-xs font-medium text-on-surface-variant bg-surface-container px-2.5 py-0.5 rounded-md whitespace-nowrap">
          No prior data
        </span>
      );
    }
    return (
      <span
        className={`text-xs font-medium px-2.5 py-0.5 rounded-md tabular-nums whitespace-nowrap ${getDeltaBadgeClass(deltaObj.direction)}`}
      >
        {deltaObj.label} {suffix}
      </span>
    );
  };

  const leadBreakdown = data?.leadBreakdown || [];
  const activities = data?.recentActivities || [];
  const followUps = data?.upcomingFollowUps || [];

  const q = searchQuery.trim().toLowerCase();
  const filteredActivities = q
    ? activities.filter((a) => `${a.title} ${a.subtitle}`.toLowerCase().includes(q))
    : activities.slice(0, 4);

  const filteredFollowUps = q
    ? followUps.filter((f) => `${f.title} ${f.contact}`.toLowerCase().includes(q))
    : followUps;

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header */}
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface text-balance">
            Business overview
          </h1>
          <p className="text-sm text-on-surface-variant">
            Track customer growth, active pipeline deals, and follow-ups for {businessName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label htmlFor="dashboard-range-select" className="text-xs font-medium text-on-surface-variant">
              Period:
            </label>
            <select
              id="dashboard-range-select"
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface text-sm focus:border-primary"
            >
              <option value="6m">Last 6 months</option>
              <option value="30d">Last 30 days</option>
              <option value="ytd">Year to date</option>
            </select>
          </div>

          <form onSubmit={handleSearchSubmit} className="relative flex items-center w-full sm:w-56">
            <Search className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search customers, leads, or deals"
              placeholder="Search CRM..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
            />
          </form>

          <button
            type="button"
            onClick={onOpenAddLead}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Add lead</span>
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">
          {error}
        </div>
      )}

      {/* 6 Core KPI Cards */}
      <section aria-label="Key business metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Total customers</h2>
            <span className="w-9 h-9 rounded-lg bg-surface-variant/60 text-primary inline-flex items-center justify-center">
              <Users className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {kpis.totalCustomers}
            </p>
            {renderDeltaBadge(kpis.deltas?.customers, 'MoM')}
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Total leads</h2>
            <span className="w-9 h-9 rounded-lg bg-info-container text-on-info-container inline-flex items-center justify-center">
              <UserSearch className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {kpis.totalLeads}
            </p>
            <span className="text-xs font-medium text-on-info-container bg-info-container px-2.5 py-0.5 rounded-md tabular-nums">
              {kpis.newLeadsCount} new
            </span>
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Active deals</h2>
            <span className="w-9 h-9 rounded-lg bg-surface-variant/60 text-primary inline-flex items-center justify-center">
              <Kanban className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {kpis.activeDeals}
            </p>
            <div className="text-right">
              <p className="font-mono text-xs text-on-surface-variant tabular-nums">
                {formatCurrency(kpis.activeDealsValue, currency)} open
              </p>
              <p className="font-mono text-[11px] text-primary tabular-nums">
                {formatCurrency(kpis.weightedPipelineValue || 0, currency)} weighted
              </p>
            </div>
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Converted leads</h2>
            <span className="w-9 h-9 rounded-lg bg-success-container text-on-success-container inline-flex items-center justify-center">
              <BadgeCheck className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {kpis.convertedLeads}
            </p>
            <span className="text-xs font-medium text-on-success-container bg-success-container px-2.5 py-0.5 rounded-md tabular-nums">
              {kpis.conversionRate}% rate
            </span>
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Pending follow-ups</h2>
            <span className="w-9 h-9 rounded-lg bg-secondary-container text-on-secondary-container inline-flex items-center justify-center">
              <CalendarClock className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {kpis.pendingFollowUps}
            </p>
            <span
              className={`text-xs font-medium px-2.5 py-0.5 rounded-md tabular-nums ${
                kpis.overdueFollowUps > 0
                  ? 'text-on-error-container bg-error-container'
                  : 'text-on-surface-variant bg-surface-container'
              }`}
            >
              {kpis.overdueFollowUps} overdue
            </span>
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">
              Monthly revenue{data?.currentMonthLabel ? ` (${data.currentMonthLabel})` : ''}
            </h2>
            <span className="w-9 h-9 rounded-lg bg-surface-variant/60 text-primary inline-flex items-center justify-center">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {formatCurrency(kpis.monthlyRevenue, currency)}
            </p>
            {renderDeltaBadge(kpis.deltas?.monthlyRevenue, 'MoM')}
          </div>
        </article>
      </section>

      {/* Charts Row: Sales Performance + Lead Conversion */}
      <section aria-label="Performance charts" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-lg font-semibold text-on-surface">Sales performance</h2>
              <p className="text-xs text-on-surface-variant">
                {data?.periodLabel
                  ? `Closed-won revenue · ${data.periodLabel}${data.timezone ? ` (${data.timezone})` : ''}`
                  : 'Closed-won revenue for the selected period'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-primary" aria-hidden="true" />
                <span>Won revenue</span>
              </span>
              <span className="font-mono text-primary bg-surface-variant/60 px-2.5 py-0.5 rounded-md tabular-nums whitespace-nowrap">
                {formatCompactCurrency(kpis.periodRevenue ?? kpis.periodRevenue6m ?? 0, currency)} total
              </span>
            </div>
          </header>

          <div className="w-full pt-2 relative">
            <svg viewBox="0 0 600 220" className="w-full h-56 overflow-visible" role="img" aria-label="Monthly sales revenue chart">
              {yTicks.map((tick, idx) => {
                const y = 20 + idx * 42.5;
                return (
                  <g key={idx}>
                    <line
                      x1="54"
                      y1={y}
                      x2="584"
                      y2={y}
                      stroke={idx === yTicks.length - 1 ? '#BDC9C6' : '#E0E3E1'}
                      strokeDasharray={idx === yTicks.length - 1 ? undefined : '3 3'}
                    />
                    <text x="46" y={y + 4} textAnchor="end" className="fill-on-surface-variant font-mono text-[11px]">
                      {formatCompactCurrency(tick, currency)}
                    </text>
                  </g>
                );
              })}

              {monthly.map((m, i) => {
                const count = Math.max(1, monthly.length);
                const plotStart = 66;
                const plotWidth = 508;
                const slotWidth = plotWidth / count;
                const barWidth = Math.min(44, Math.max(16, slotWidth * 0.56));
                const centerX = plotStart + slotWidth * (i + 0.5);
                const chartHeight = 170;
                const baselineY = 190;
                const rev = Number(m.revenue || 0);
                const actualH = rev > 0 ? Math.max(4, (rev / maxChartVal) * chartHeight) : 0;
                const isLast = i === monthly.length - 1;
                return (
                  <g key={m.monthKey}>
                    {actualH > 0 && (
                      <rect
                        x={centerX - barWidth / 2}
                        y={baselineY - actualH}
                        width={barWidth}
                        height={actualH}
                        rx="4"
                        fill={isLast ? '#0F766E' : '#005C55'}
                      >
                        <title>{`${m.fullLabel} Revenue: ${formatCurrency(rev, currency)} (${m.wonDeals || 0} won)`}</title>
                      </rect>
                    )}
                    <text
                      x={centerX}
                      y="210"
                      textAnchor="middle"
                      className={`text-[12px] ${isLast ? 'fill-on-surface font-semibold' : 'fill-on-surface-variant'}`}
                    >
                      {m.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            {totalChartRevenue === 0 && (
              <p className="text-xs text-on-surface-variant text-center mt-2">
                No closed-won revenue recorded in this period.
              </p>
            )}
          </div>
        </article>

        <article className="lg:col-span-5 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-headline text-lg font-semibold text-on-surface">Lead conversion</h2>
              <p className="text-xs text-on-surface-variant">
                Current breakdown of {kpis.totalLeads} workspace leads
              </p>
            </div>
            <span className="font-mono text-xs text-on-success-container bg-success-container px-2.5 py-0.5 rounded-md tabular-nums whitespace-nowrap">
              {kpis.conversionRate}% converted
            </span>
          </header>

          <div className="flex flex-col gap-3.5">
            {leadBreakdown.map((item) => (
              <div key={item.stage} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-on-surface">{item.stage}</span>
                  <span className="font-mono text-on-surface-variant tabular-nums">
                    {item.count} ({item.percent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                  <div
                    className={`h-2.5 rounded-full transition-all duration-300 ${STAGE_BAR_COLORS[item.stage] || 'bg-primary'}`}
                    style={{ width: `${Math.min(100, Math.max(item.count > 0 ? 4 : 0, item.percent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* Bottom Row: Recent Activities + Upcoming Follow-ups */}
      <section aria-label="Activities and follow-ups" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-6 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-lg font-semibold text-on-surface">Recent activities</h2>
              <p className="text-xs text-on-surface-variant">Latest updates across customers, deals, and AI drafts</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
            >
              View reports
            </button>
          </header>

          {filteredActivities.length === 0 ? (
            <p className="py-6 text-sm text-on-surface-variant text-center">No recent activities found.</p>
          ) : (
            <ul className="divide-y divide-outline-variant/40">
              {filteredActivities.map((a) => (
                <li key={a.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <ActivityIcon type={a.type} />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <p className="text-sm font-medium text-on-surface truncate">{a.title}</p>
                      <p className="text-xs text-on-surface-variant truncate">{a.subtitle}</p>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-on-surface-variant shrink-0 tabular-nums">
                    {formatRelativeTime(a.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="lg:col-span-6 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-lg font-semibold text-on-surface">Upcoming follow-ups</h2>
              <p className="text-xs text-on-surface-variant">Scheduled calls, emails, and overdue reminders</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('follow-ups')}
              className="text-xs font-medium text-primary hover:underline whitespace-nowrap"
            >
              Manage all
            </button>
          </header>

          {filteredFollowUps.length === 0 ? (
            <p className="py-6 text-sm text-on-surface-variant text-center">No upcoming follow-ups scheduled.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {filteredFollowUps.map((item) => (
                <li
                  key={item.id}
                  className={`p-3 rounded-lg bg-surface-container-low border border-outline-variant/50 flex items-center justify-between gap-3 transition-opacity ${
                    item.completed ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={item.completed}
                      onChange={() => handleToggleFollowUp(item)}
                      aria-label={`Mark ${item.title} completed`}
                      className="w-4 h-4 rounded-sm border-outline text-primary accent-primary shrink-0"
                    />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-sm font-semibold text-on-surface truncate ${
                            item.completed ? 'line-through' : ''
                          }`}
                        >
                          {item.title}
                        </span>
                        <StatusBadge status={item.completed ? 'completed' : item.category} />
                      </div>
                      <p className="text-xs text-on-surface-variant truncate">
                        {item.contact} · {item.datetime}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}
