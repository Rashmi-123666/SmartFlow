import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveTimezone,
  getDateTimePartsInTz,
  normalizeCalendarDate,
  zonedStartOfDayUtcMs,
  computeRangeBounds,
  formatPercentDelta,
  formatCountDelta,
  formatRateDelta,
  buildDashboardPayload,
  buildReportsPayload,
} from '../../server/services/analyticsService.js';

describe('analyticsService unit tests', () => {
  it('resolves valid IANA timezones and falls back to UTC for invalid ones', () => {
    assert.equal(resolveTimezone('Asia/Kolkata'), 'Asia/Kolkata');
    assert.equal(resolveTimezone('America/Los_Angeles'), 'America/Los_Angeles');
    assert.equal(resolveTimezone('Not/A_Timezone'), 'UTC');
    assert.equal(resolveTimezone(''), 'UTC');
  });

  it('normalizes calendar date overflow and leap years safely', () => {
    assert.deepEqual(normalizeCalendarDate(2026, 12, 32), { year: 2027, month: 1, day: 1 });
    assert.deepEqual(normalizeCalendarDate(2026, 1, 0), { year: 2025, month: 12, day: 31 });
    assert.deepEqual(normalizeCalendarDate(2024, 2, 29), { year: 2024, month: 2, day: 29 });
    assert.deepEqual(normalizeCalendarDate(2026, 2, 29), { year: 2026, month: 3, day: 1 });
  });

  it('computes timezone-accurate day boundaries across UTC and Asia/Kolkata', () => {
    // 2026-12-26 00:00:00 IST (UTC+05:30) equals 2026-12-25 18:30:00 UTC
    const kolkataStartMs = zonedStartOfDayUtcMs(2026, 12, 26, 'Asia/Kolkata');
    assert.equal(new Date(kolkataStartMs).toISOString(), '2026-12-25T18:30:00.000Z');

    const parts = getDateTimePartsInTz(new Date('2026-12-25T19:00:00.000Z'), 'Asia/Kolkata');
    assert.equal(parts.year, 2026);
    assert.equal(parts.month, 12);
    assert.equal(parts.day, 26);
    assert.equal(parts.hour, 0);
    assert.equal(parts.minute, 30);
  });

  it('handles America/Los_Angeles DST spring-forward boundary accurately', () => {
    // 2026-03-08 is US DST spring forward (PST UTC-8 -> PDT UTC-7)
    const startMs = zonedStartOfDayUtcMs(2026, 3, 8, 'America/Los_Angeles');
    assert.equal(new Date(startMs).toISOString(), '2026-03-08T08:00:00.000Z');
    const nextMs = zonedStartOfDayUtcMs(2026, 3, 9, 'America/Los_Angeles');
    assert.equal(new Date(nextMs).toISOString(), '2026-03-09T07:00:00.000Z');
    assert.equal((nextMs - startMs) / (60 * 60 * 1000), 23);
  });

  it('computes 30d, 6m, and ytd date range bounds consistently', () => {
    const fixedNow = new Date('2026-06-15T12:00:00.000Z');

    const b30 = computeRangeBounds('30d', 'UTC', fixedNow);
    assert.equal(b30.startDateIso, '2026-05-17');
    assert.equal(b30.endDateIso, '2026-06-15');
    assert.equal(b30.monthDivisor, 1);

    const b6m = computeRangeBounds('6m', 'UTC', fixedNow);
    assert.equal(b6m.startDateIso, '2026-01-01');
    assert.equal(b6m.endDateIso, '2026-06-15');
    assert.equal(b6m.buckets.length, 6);
    assert.equal(b6m.monthDivisor, 6);

    const bYtd = computeRangeBounds('ytd', 'UTC', fixedNow);
    assert.equal(bYtd.startDateIso, '2026-01-01');
    assert.equal(bYtd.endDateIso, '2026-06-15');
    assert.equal(bYtd.buckets.length, 6);
    assert.equal(new Date(bYtd.prevStartMs).toISOString(), '2025-01-01T00:00:00.000Z');
    assert.equal(new Date(bYtd.prevEndMs).toISOString(), '2025-06-16T00:00:00.000Z');
  });

  it('formats period comparison deltas and avoids division by zero', () => {
    assert.deepEqual(formatPercentDelta(50, 0), { label: null, value: null, direction: 'none' });
    assert.deepEqual(formatPercentDelta(150, 100), { label: '+50%', value: 50, direction: 'up' });
    assert.deepEqual(formatPercentDelta(80, 100), { label: '-20%', value: -20, direction: 'down' });
    assert.deepEqual(formatPercentDelta(100, 100), { label: '0%', value: 0, direction: 'flat' });

    assert.deepEqual(formatCountDelta(3, 0, 'lead', 'leads'), { label: null, value: null, direction: 'none' });
    assert.deepEqual(formatCountDelta(3, 2, 'lead', 'leads'), { label: '+1 lead', value: 1, direction: 'up' });
    assert.deepEqual(formatCountDelta(1, 4, 'lead', 'leads'), { label: '-3 leads', value: -3, direction: 'down' });

    assert.deepEqual(formatRateDelta(25, 0, 0), { label: null, value: null, direction: 'none' });
    assert.deepEqual(formatRateDelta(35.5, 20.0, 10), { label: '+15.5 pts', value: 15.5, direction: 'up' });
  });

  it('builds accurate reports with zero hardcoded baselines on empty data', () => {
    const fixedNow = new Date('2026-12-15T12:00:00.000Z');
    const report = buildReportsPayload({
      leadRows: [],
      dealRows: [],
      range: 'ytd',
      timezone: 'UTC',
      now: fixedNow,
    });

    assert.equal(report.range, 'ytd');
    assert.equal(report.summary.totalLeads, 0);
    assert.equal(report.summary.convertedLeads, 0);
    assert.equal(report.summary.conversionRate, 0);
    assert.equal(report.summary.totalRevenue, 0);
    assert.equal(report.summary.avgMonthlyRevenue, 0);
    assert.equal(report.summary.leadDelta, null);
    assert.equal(report.summary.revenueDelta, null);
    assert.equal(report.dealSummary.winRate, 0);
    assert.equal(report.totalLeadRecords, 0);
    assert.ok(report.leadSources.every((s) => s.count === 0 && s.percent === 0));
  });

  it('aligns dashboard 6m revenue and reports 6m revenue identically across timezone boundaries', () => {
    const fixedNow = new Date('2026-12-26T12:00:00.000Z');
    const customers = [
      { id: 1, status: 'Active', created_at: '2026-12-05T10:00:00.000Z' },
      { id: 2, status: 'Active', created_at: '2026-11-10T10:00:00.000Z' },
    ];
    const leads = [
      { id: 1, status: 'Converted', source: 'Referral', estimated_value: 2000, created_at: '2026-12-01T10:00:00.000Z' },
      { id: 2, status: 'New', source: 'Website Form', estimated_value: 1500, created_at: '2026-11-20T10:00:00.000Z' },
      // 2026-06-30 20:00 UTC is 2026-07-01 01:30 IST (inside Jul-Dec 6m window for Asia/Kolkata, outside for UTC)
      { id: 3, status: 'Interested', source: 'LinkedIn', estimated_value: 3000, created_at: '2026-06-30T20:00:00.000Z' },
    ];
    const deals = [
      { id: 1, value: 12000, stage: 'Won', created_at: '2026-11-01T00:00:00.000Z', updated_at: '2026-12-10T00:00:00.000Z' },
      { id: 2, value: 6000, stage: 'Won', created_at: '2026-10-01T00:00:00.000Z', updated_at: '2026-11-15T00:00:00.000Z' },
      { id: 3, value: 4000, stage: 'Lost', created_at: '2026-11-02T00:00:00.000Z', updated_at: '2026-12-12T00:00:00.000Z' },
      { id: 4, value: 9000, stage: 'Proposal Sent', created_at: '2026-12-05T00:00:00.000Z', updated_at: '2026-12-05T00:00:00.000Z' },
    ];
    const followUps = [
      { id: 1, title: 'Call', contact: 'A', datetime: 'Today', category: 'overdue', notes: '', completed: 0 },
      { id: 2, title: 'Email', contact: 'B', datetime: 'Done', category: 'today', notes: '', completed: 1 },
    ];

    const dashUtc = buildDashboardPayload({ customers, leads, deals, followUps, activities: [], timezone: 'UTC', now: fixedNow });
    const repUtc = buildReportsPayload({ leadRows: leads, dealRows: deals, range: '6m', timezone: 'UTC', now: fixedNow });
    const repIst = buildReportsPayload({ leadRows: leads, dealRows: deals, range: '6m', timezone: 'Asia/Kolkata', now: fixedNow });

    assert.equal(dashUtc.kpis.periodRevenue6m, repUtc.summary.totalRevenue);
    assert.equal(dashUtc.kpis.monthlyRevenue, 12000);
    assert.equal(dashUtc.kpis.deltas.monthlyRevenue.label, '+100%');
    assert.equal(dashUtc.kpis.deltas.customers.label, '0%');
    assert.equal(dashUtc.kpis.activeDeals, 1);
    assert.equal(dashUtc.kpis.activeDealsValue, 9000);
    assert.equal(dashUtc.kpis.pendingFollowUps, 1);
    assert.equal(dashUtc.kpis.overdueFollowUps, 1);

    // Referral normalizes to Referrals label
    const referrals = repUtc.leadSources.find((s) => s.name === 'Referrals');
    assert.equal(referrals?.count, 1);
    assert.equal(repUtc.dealSummary.winRate, 66.7);

    // Timezone boundary check: 2026-06-30T20:00:00Z falls in July for IST, June for UTC
    assert.equal(repUtc.summary.totalLeads, 2);
    assert.equal(repIst.summary.totalLeads, 3);
  });

  it('defaults unknown report range strings to 6m safely', () => {
    const fixedNow = new Date('2026-12-15T12:00:00.000Z');
    const report = buildReportsPayload({ leadRows: [], dealRows: [], range: 'quarter', timezone: 'UTC', now: fixedNow });
    assert.equal(report.range, '6m');
    assert.equal(report.monthlyPerformance.length, 6);
  });
});
