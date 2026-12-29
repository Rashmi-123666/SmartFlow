import React, { useEffect, useState, useCallback } from 'react';
import { UserSearch, BadgeCheck, TrendingUp, Wallet, Download } from 'lucide-react';
import { api } from '../services/api';
import { formatCurrency, formatCompactCurrency } from '../utils/format';

const SOURCE_BAR_COLORS = {
  Referrals: 'bg-primary',
  'Website Form': 'bg-info',
  LinkedIn: 'bg-warning',
  'Cold Outreach': 'bg-secondary',
};

export function ReportsPage({ user }) {
  const [range, setRange] = useState('6m');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const currency = user?.workspace?.currency || 'USD';

  const loadReports = useCallback(async (selectedRange) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/reports?range=${encodeURIComponent(selectedRange)}`);
      setReport(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports(range);
  }, [range, loadReports]);

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      await api.downloadCsv(`/api/reports/export?range=${encodeURIComponent(range)}`, `reports-${range}.csv`);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const summary = report?.summary || {
    totalLeads: 0,
    convertedLeads: 0,
    conversionRate: 0,
    totalRevenue: 0,
    avgMonthlyRevenue: 0,
    leadDelta: null,
    convertedDelta: null,
    rateDelta: null,
    revenueDelta: null,
    deltas: {},
  };

  const dealSummary = report?.dealSummary || {
    totalDeals: 0,
    activeDeals: 0,
    activeValue: 0,
    openPipelineValue: 0,
    weightedPipelineValue: 0,
    totalExpectedRevenue: 0,
    wonDeals: 0,
    wonValue: 0,
    lostDeals: 0,
    lostValue: 0,
    winRate: 0,
  };

  const monthly = report?.monthlyPerformance || [];
  const leadSources = report?.leadSources || [];
  const periodLabel = report?.periodLabel || '';
  const timezone = report?.timezone || '';

  const maxRev = Math.max(1000, ...monthly.map((m) => Number(m.revenue || 0)));
  const yTicks = [maxRev, maxRev * 0.75, maxRev * 0.5, maxRev * 0.25, 0];

  const points = monthly.map((m, i) => {
    const x = monthly.length > 1 ? 96 + (i / (monthly.length - 1)) * 440 : 316;
    const y = 190 - ((Number(m.revenue || 0) / maxRev) * 170);
    return { x, y, ...m };
  });

  const polylineStr = points.map((p) => `${p.x},${p.y}`).join(' ');

  const getDeltaBadgeClass = (direction) => {
    if (direction === 'down') return 'bg-error-container text-on-error-container';
    if (direction === 'flat') return 'bg-surface-container text-on-surface-variant';
    return 'bg-success-container text-on-success-container';
  };

  const renderDeltaBadge = (deltaObj, fallbackLabel) => {
    const label = deltaObj?.label ?? fallbackLabel;
    if (!label || loading) return null;
    return (
      <span
        className={`text-xs font-medium px-2.5 py-0.5 rounded-md tabular-nums ${getDeltaBadgeClass(deltaObj?.direction)}`}
      >
        {label}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface">
            Reports &amp; analytics
          </h1>
          <p className="text-sm text-on-surface-variant">
            Evaluate lead conversion rates, revenue trends, and acquisition sources.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="date-range-select" className="text-xs font-medium text-on-surface-variant">
            Period:
          </label>
          <select
            id="date-range-select"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface text-sm focus:border-primary"
          >
            <option value="6m">Last 6 months</option>
            <option value="30d">Last 30 days</option>
            <option value="ytd">Year to date</option>
          </select>
          <button
            type="button"
            disabled={exporting || loading}
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-[17px] h-[17px]" aria-hidden="true" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">
          {error}
        </div>
      )}

      {/* Top 4 Analytics KPIs */}
      <section aria-label="Analytics summary metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Total leads</h2>
            <span className="w-9 h-9 rounded-lg bg-info-container text-on-info-container inline-flex items-center justify-center">
              <UserSearch className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {loading ? '—' : summary.totalLeads}
            </p>
            {renderDeltaBadge(summary.deltas?.leads, summary.leadDelta)}
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Converted leads</h2>
            <span className="w-9 h-9 rounded-lg bg-success-container text-on-success-container inline-flex items-center justify-center">
              <BadgeCheck className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {loading ? '—' : summary.convertedLeads}
            </p>
            {renderDeltaBadge(summary.deltas?.converted, summary.convertedDelta)}
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Conversion rate</h2>
            <span className="w-9 h-9 rounded-lg bg-surface-variant/60 text-primary inline-flex items-center justify-center">
              <TrendingUp className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {loading ? '—' : `${summary.conversionRate}%`}
            </p>
            {renderDeltaBadge(summary.deltas?.rate, summary.rateDelta)}
          </div>
        </article>

        <article className="h-full bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium text-on-surface-variant">Total revenue</h2>
            <span className="w-9 h-9 rounded-lg bg-secondary-container text-on-secondary-container inline-flex items-center justify-center">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </span>
          </header>
          <div className="flex items-center justify-between gap-2">
            <p className="font-headline text-[28px] leading-9 font-semibold text-on-surface tabular-nums">
              {loading ? '—' : formatCurrency(summary.totalRevenue, currency)}
            </p>
            {renderDeltaBadge(summary.deltas?.revenue, summary.revenueDelta)}
          </div>
        </article>
      </section>

      {/* Pipeline Forecast Summary Strip */}
      <section aria-label="Pipeline forecast metrics" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Open pipeline</p>
            <p className="font-headline text-[20px] leading-7 font-semibold text-on-surface tabular-nums mt-0.5">
              {loading ? '—' : formatCurrency(dealSummary.openPipelineValue ?? dealSummary.activeValue, currency)}
            </p>
          </div>
          <span className="font-mono text-xs text-on-surface-variant tabular-nums">
            {loading ? '' : `${dealSummary.activeDeals} open`}
          </span>
        </article>
        <article className="bg-surface-container-lowest border border-primary/40 rounded-xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-primary">Weighted forecast</p>
            <p className="font-headline text-[20px] leading-7 font-semibold text-primary tabular-nums mt-0.5">
              {loading ? '—' : formatCurrency(dealSummary.weightedPipelineValue || 0, currency)}
            </p>
          </div>
          <span className="text-xs text-on-surface-variant">Value × prob.</span>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Expected total</p>
            <p className="font-headline text-[20px] leading-7 font-semibold text-success tabular-nums mt-0.5">
              {loading ? '—' : formatCurrency(dealSummary.totalExpectedRevenue ?? dealSummary.wonValue, currency)}
            </p>
          </div>
          <span className="text-xs text-on-surface-variant">Won + weighted</span>
        </article>
      </section>

      {/* Charts Row: Revenue Trend + Lead Sources */}
      <section aria-label="Revenue trends and lead sources" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-lg font-semibold text-on-surface">Revenue trends</h2>
              <p className="text-xs text-on-surface-variant">
                {periodLabel
                  ? `Closed-won revenue · ${periodLabel}${timezone ? ` (${timezone})` : ''}`
                  : 'Monthly closed-won revenue'}
              </p>
            </div>
            <span className="font-mono text-xs text-primary bg-surface-variant/60 px-2.5 py-1 rounded-md tabular-nums whitespace-nowrap">
              Avg {formatCompactCurrency(summary.avgMonthlyRevenue, currency)} / mo
            </span>
          </header>

          <div className="w-full pt-2">
            <svg viewBox="0 0 600 220" className="w-full h-56 overflow-visible" role="img" aria-label="Revenue trend line chart">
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

              {points.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#005C55"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={polylineStr}
                />
              )}

              {points.map((p, i) => {
                const isLast = i === points.length - 1;
                return (
                  <g key={p.monthKey}>
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={isLast ? 6 : 5}
                      fill={isLast ? '#A73A00' : '#FFFFFF'}
                      stroke={isLast ? '#FFFFFF' : '#005C55'}
                      strokeWidth={isLast ? 2 : 2.5}
                    >
                      <title>{`${p.fullLabel}: ${formatCurrency(p.revenue, currency)} (${p.wonDeals || 0} won)`}</title>
                    </circle>
                    <text
                      x={p.x}
                      y="210"
                      textAnchor="middle"
                      className={`text-[12px] ${isLast ? 'fill-on-surface font-semibold' : 'fill-on-surface-variant'}`}
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </article>

        <article className="lg:col-span-5 bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-6 shadow-sm flex flex-col justify-between gap-4">
          <header>
            <h2 className="font-headline text-lg font-semibold text-on-surface">Lead sources</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Share of {loading ? '—' : report?.totalLeadRecords || 0} leads in selected period by channel
            </p>
          </header>

          <div className="flex flex-col gap-4">
            {leadSources.map((src) => (
              <div key={src.name} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-on-surface">{src.name}</span>
                  <span className="font-mono text-on-surface-variant tabular-nums">
                    {src.count} ({src.percent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                  <div
                    className={`h-2.5 rounded-full transition-all duration-300 ${SOURCE_BAR_COLORS[src.name] || 'bg-primary'}`}
                    style={{ width: `${Math.min(100, Math.max(src.count > 0 ? 4 : 0, src.percent))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      {/* Monthly Business Performance Table */}
      <section aria-label="Monthly business performance">
        <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl shadow-sm overflow-x-auto">
          <header className="px-6 py-4 border-b border-outline-variant/40 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-lg font-semibold text-on-surface">Monthly business performance</h2>
            <p className="text-xs text-on-surface-variant tabular-nums">
              {loading
                ? 'Loading deal totals…'
                : `${dealSummary.wonDeals} won · ${dealSummary.activeDeals} active · ${dealSummary.lostDeals} lost · Win rate ${dealSummary.winRate}%`}
            </p>
          </header>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant/60">
                <th scope="col" className="px-4 py-3 text-xs font-medium text-on-surface-variant whitespace-nowrap">Month</th>
                <th scope="col" className="px-4 py-3 text-xs font-medium text-on-surface-variant text-right whitespace-nowrap">New leads</th>
                <th scope="col" className="px-4 py-3 text-xs font-medium text-on-surface-variant text-right whitespace-nowrap">Converted</th>
                <th scope="col" className="px-4 py-3 text-xs font-medium text-on-surface-variant text-right whitespace-nowrap">Conversion rate</th>
                <th scope="col" className="px-4 py-3 text-xs font-medium text-on-surface-variant text-right whitespace-nowrap">Won deals</th>
                <th scope="col" className="px-4 py-3 text-xs font-medium text-on-surface-variant text-right whitespace-nowrap">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/40">
              {monthly.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-sm text-on-surface-variant">
                    No records found for this date range.
                  </td>
                </tr>
              ) : (
                [...monthly].reverse().map((m) => {
                  const rate = m.newLeads > 0 ? ((m.convertedLeads / m.newLeads) * 100).toFixed(1) : '0.0';
                  return (
                    <tr key={m.monthKey} className="hover:bg-surface-container-low/60 transition-colors">
                      <td className="px-4 py-3 text-sm text-on-surface whitespace-nowrap">{m.fullLabel}</td>
                      <td className="px-4 py-3 font-mono text-xs text-on-surface text-right tabular-nums">{m.newLeads}</td>
                      <td className="px-4 py-3 font-mono text-xs text-on-surface text-right tabular-nums">{m.convertedLeads}</td>
                      <td className="px-4 py-3 font-mono text-xs text-success text-right tabular-nums">{rate}%</td>
                      <td className="px-4 py-3 font-mono text-xs text-on-surface text-right tabular-nums">{m.wonDeals || 0}</td>
                      <td className="px-4 py-3 font-mono text-xs font-medium text-on-surface text-right tabular-nums">
                        {formatCurrency(m.revenue, currency)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
