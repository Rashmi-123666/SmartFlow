import { query } from '../db.js';
import { computePipelineForecast, getEffectiveProbability } from '../utils/deals.js';
import { deriveFollowUpCategory, formatDueAtLocalInput } from '../utils/scheduling.js';

export const VALID_RANGES = new Set(['30d', '6m', 'ytd']);
export const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function resolveTimezone(tz) {
  const candidate = String(tz || 'UTC').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

export function getDateTimePartsInTz(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') {
      parts[p.type] = Number(p.value);
    }
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

export function normalizeCalendarDate(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

export function zonedStartOfDayUtcMs(year, month, day, timeZone) {
  const norm = normalizeCalendarDate(year, month, day);
  const targetAsUtc = Date.UTC(norm.year, norm.month - 1, norm.day, 0, 0, 0, 0);

  const offsetAt = (ms) => {
    const p = getDateTimePartsInTz(new Date(ms), timeZone);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    return localAsUtc - ms;
  };

  const firstPass = targetAsUtc - offsetAt(targetAsUtc);
  return targetAsUtc - offsetAt(firstPass);
}

export function formatMonthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function formatDateIso(year, month, day) {
  const norm = normalizeCalendarDate(year, month, day);
  return `${norm.year}-${String(norm.month).padStart(2, '0')}-${String(norm.day).padStart(2, '0')}`;
}

export function buildMonthBuckets(startYear, startMonth, endYear, endMonth) {
  const buckets = [];
  let y = startYear;
  let m = startMonth;
  while (y < endYear || (y === endYear && m <= endMonth)) {
    buckets.push({
      monthKey: formatMonthKey(y, m),
      label: MONTH_SHORT[m - 1],
      fullLabel: `${MONTH_LONG[m - 1]} ${y}`,
      newLeads: 0,
      convertedLeads: 0,
      revenue: 0,
      wonDeals: 0,
      totalDeals: 0,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return buckets;
}

export function parseTimestampMs(raw) {
  if (!raw) return null;
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isNaN(t) ? null : t;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const parsed = Date.parse(str);
  return Number.isNaN(parsed) ? null : parsed;
}

export function normalizeRange(raw) {
  const candidate = String(raw || '6m').trim().toLowerCase();
  return VALID_RANGES.has(candidate) ? candidate : '6m';
}

export function computeRangeBounds(range, timeZone, now = new Date()) {
  const today = getDateTimePartsInTz(now, timeZone);
  const endDate = normalizeCalendarDate(today.year, today.month, today.day + 1);
  const endMs = zonedStartOfDayUtcMs(endDate.year, endDate.month, endDate.day, timeZone);

  if (range === '30d') {
    const startDate = normalizeCalendarDate(today.year, today.month, today.day - 29);
    const prevStartDate = normalizeCalendarDate(startDate.year, startDate.month, startDate.day - 30);
    const startMs = zonedStartOfDayUtcMs(startDate.year, startDate.month, startDate.day, timeZone);
    const prevStartMs = zonedStartOfDayUtcMs(prevStartDate.year, prevStartDate.month, prevStartDate.day, timeZone);
    return {
      startMs,
      endMs,
      prevStartMs,
      prevEndMs: startMs,
      startDateIso: formatDateIso(startDate.year, startDate.month, startDate.day),
      endDateIso: formatDateIso(today.year, today.month, today.day),
      periodLabel: `Last 30 days (${MONTH_SHORT[startDate.month - 1]} ${startDate.day} – ${MONTH_SHORT[today.month - 1]} ${today.day}, ${today.year})`,
      monthDivisor: 1,
      buckets: buildMonthBuckets(startDate.year, startDate.month, today.year, today.month),
    };
  }

  if (range === 'ytd') {
    const startDate = { year: today.year, month: 1, day: 1 };
    const prevStartDate = { year: today.year - 1, month: 1, day: 1 };
    const prevEndDate = normalizeCalendarDate(today.year - 1, today.month, today.day + 1);
    const startMs = zonedStartOfDayUtcMs(startDate.year, startDate.month, startDate.day, timeZone);
    const prevStartMs = zonedStartOfDayUtcMs(prevStartDate.year, prevStartDate.month, prevStartDate.day, timeZone);
    const prevEndMs = zonedStartOfDayUtcMs(prevEndDate.year, prevEndDate.month, prevEndDate.day, timeZone);
    const buckets = buildMonthBuckets(today.year, 1, today.year, today.month);
    return {
      startMs,
      endMs,
      prevStartMs,
      prevEndMs,
      startDateIso: formatDateIso(startDate.year, startDate.month, startDate.day),
      endDateIso: formatDateIso(today.year, today.month, today.day),
      periodLabel: `Year to date (Jan 1 – ${MONTH_SHORT[today.month - 1]} ${today.day}, ${today.year})`,
      monthDivisor: buckets.length || 1,
      buckets,
    };
  }

  // Default: '6m' (current month + previous 5 full calendar months)
  const startDate = normalizeCalendarDate(today.year, today.month - 5, 1);
  const prevStartDate = normalizeCalendarDate(startDate.year, startDate.month - 6, 1);
  const startMs = zonedStartOfDayUtcMs(startDate.year, startDate.month, startDate.day, timeZone);
  const prevStartMs = zonedStartOfDayUtcMs(prevStartDate.year, prevStartDate.month, prevStartDate.day, timeZone);
  const buckets = buildMonthBuckets(startDate.year, startDate.month, today.year, today.month);
  return {
    startMs,
    endMs,
    prevStartMs,
    prevEndMs: startMs,
    startDateIso: formatDateIso(startDate.year, startDate.month, startDate.day),
    endDateIso: formatDateIso(today.year, today.month, today.day),
    periodLabel: `Last 6 months (${MONTH_SHORT[startDate.month - 1]} ${startDate.year} – ${MONTH_SHORT[today.month - 1]} ${today.year})`,
    monthDivisor: buckets.length || 1,
    buckets,
  };
}

export function summarizeWindow(leads, deals, startMs, endMs) {
  const leadsInWindow = leads.filter((l) => l.createdMs !== null && l.createdMs >= startMs && l.createdMs < endMs);
  const totalLeads = leadsInWindow.length;
  const convertedLeads = leadsInWindow.filter((l) => l.status === 'Converted').length;
  const conversionRate = totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : 0;

  const dealsCreatedInWindow = deals.filter((d) => d.createdMs !== null && d.createdMs >= startMs && d.createdMs < endMs);
  const wonDealsInWindow = deals.filter(
    (d) => d.stage === 'Won' && d.closedMs !== null && d.closedMs >= startMs && d.closedMs < endMs
  );
  const lostDealsInWindow = deals.filter(
    (d) => d.stage === 'Lost' && d.closedMs !== null && d.closedMs >= startMs && d.closedMs < endMs
  );
  const activeDealsInWindow = dealsCreatedInWindow.filter((d) => d.stage !== 'Won' && d.stage !== 'Lost');

  const wonValue = Number(wonDealsInWindow.reduce((sum, d) => sum + d.valueNum, 0).toFixed(2));
  const lostValue = Number(lostDealsInWindow.reduce((sum, d) => sum + d.valueNum, 0).toFixed(2));
  const activeValue = Number(activeDealsInWindow.reduce((sum, d) => sum + d.valueNum, 0).toFixed(2));
  const weightedActiveValue = Number(
    activeDealsInWindow
      .reduce((sum, d) => sum + (d.valueNum * getEffectiveProbability(d.stage, d.probability)) / 100, 0)
      .toFixed(2)
  );
  const closedCount = wonDealsInWindow.length + lostDealsInWindow.length;
  const winRate = closedCount > 0 ? Number(((wonDealsInWindow.length / closedCount) * 100).toFixed(1)) : 0;

  return {
    leadsInWindow,
    dealsCreatedInWindow,
    wonDealsInWindow,
    totalLeads,
    convertedLeads,
    conversionRate,
    totalRevenue: wonValue,
    dealSummary: {
      totalDeals: dealsCreatedInWindow.length,
      activeDeals: activeDealsInWindow.length,
      activeValue,
      weightedPipelineValue: weightedActiveValue,
      wonDeals: wonDealsInWindow.length,
      wonValue,
      lostDeals: lostDealsInWindow.length,
      lostValue,
      winRate,
    },
  };
}

export function formatPercentDelta(current, previous) {
  if (!Number.isFinite(previous) || previous <= 0) {
    return { label: null, value: null, direction: 'none' };
  }
  const pct = Number((((current - previous) / previous) * 100).toFixed(1));
  return {
    label: `${pct > 0 ? '+' : ''}${pct}%`,
    value: pct,
    direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
  };
}

export function formatCountDelta(current, previous, singular, plural) {
  if (previous <= 0 && current <= 0) {
    return { label: null, value: null, direction: 'none' };
  }
  if (previous <= 0) {
    return { label: null, value: null, direction: 'none' };
  }
  const diff = current - previous;
  const unit = Math.abs(diff) === 1 ? singular : plural;
  return {
    label: `${diff > 0 ? '+' : ''}${diff} ${unit}`,
    value: diff,
    direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
  };
}

export function formatRateDelta(currentRate, previousRate, previousLeadsCount) {
  if (previousLeadsCount <= 0) {
    return { label: null, value: null, direction: 'none' };
  }
  const diff = Number((currentRate - previousRate).toFixed(1));
  return {
    label: `${diff > 0 ? '+' : ''}${diff} pts`,
    value: diff,
    direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
  };
}

export function buildDashboardPayload({
  customers,
  leads,
  deals,
  followUps,
  activities,
  timezone,
  range: requestedRange = '6m',
  now = new Date(),
}) {
  const range = normalizeRange(requestedRange);
  const timeZone = resolveTimezone(timezone);
  const today = getDateTimePartsInTz(now, timeZone);
  const curMonthStart = normalizeCalendarDate(today.year, today.month, 1);
  const prevMonthStart = normalizeCalendarDate(today.year, today.month - 1, 1);
  const tomorrow = normalizeCalendarDate(today.year, today.month, today.day + 1);

  const curMonthStartMs = zonedStartOfDayUtcMs(curMonthStart.year, curMonthStart.month, 1, timeZone);
  const prevMonthStartMs = zonedStartOfDayUtcMs(prevMonthStart.year, prevMonthStart.month, 1, timeZone);
  const endMs = zonedStartOfDayUtcMs(tomorrow.year, tomorrow.month, tomorrow.day, timeZone);

  const rangeBounds = computeRangeBounds(range, timeZone, now);
  const bucketMap = new Map(rangeBounds.buckets.map((b) => [b.monthKey, b]));

  const parsedLeads = leads.map((l) => ({
    ...l,
    createdMs: parseTimestampMs(l.created_at),
  }));

  const parsedDeals = deals.map((d) => ({
    ...d,
    valueNum: Number(d.value) || 0,
    probability: getEffectiveProbability(d.stage, d.probability),
    createdMs: parseTimestampMs(d.created_at),
    closedMs: parseTimestampMs(d.updated_at || d.created_at),
  }));

  const parsedCustomers = customers.map((c) => ({
    ...c,
    createdMs: parseTimestampMs(c.created_at),
  }));

  for (const l of parsedLeads) {
    if (l.createdMs !== null && l.createdMs >= rangeBounds.startMs && l.createdMs < rangeBounds.endMs) {
      const p = getDateTimePartsInTz(new Date(l.createdMs), timeZone);
      const bucket = bucketMap.get(formatMonthKey(p.year, p.month));
      if (bucket) {
        bucket.newLeads += 1;
        if (l.status === 'Converted') bucket.convertedLeads += 1;
      }
    }
  }

  for (const d of parsedDeals) {
    if (d.createdMs !== null && d.createdMs >= rangeBounds.startMs && d.createdMs < rangeBounds.endMs) {
      const p = getDateTimePartsInTz(new Date(d.createdMs), timeZone);
      const bucket = bucketMap.get(formatMonthKey(p.year, p.month));
      if (bucket) bucket.totalDeals += 1;
    }
    if (
      d.stage === 'Won' &&
      d.closedMs !== null &&
      d.closedMs >= rangeBounds.startMs &&
      d.closedMs < rangeBounds.endMs
    ) {
      const p = getDateTimePartsInTz(new Date(d.closedMs), timeZone);
      const bucket = bucketMap.get(formatMonthKey(p.year, p.month));
      if (bucket) {
        bucket.wonDeals += 1;
        bucket.revenue = Number((bucket.revenue + d.valueNum).toFixed(2));
      }
    }
  }

  const forecast = computePipelineForecast(parsedDeals);
  const periodSummary = summarizeWindow(parsedLeads, parsedDeals, rangeBounds.startMs, rangeBounds.endMs);
  const prevPeriodSummary = summarizeWindow(parsedLeads, parsedDeals, rangeBounds.prevStartMs, rangeBounds.prevEndMs);

  const currentMonthWonRevenue = Number(
    parsedDeals
      .filter((d) => d.stage === 'Won' && d.closedMs !== null && d.closedMs >= curMonthStartMs && d.closedMs < endMs)
      .reduce((sum, d) => sum + d.valueNum, 0)
      .toFixed(2)
  );
  const prevMonthWonRevenue = Number(
    parsedDeals
      .filter(
        (d) =>
          d.stage === 'Won' &&
          d.closedMs !== null &&
          d.closedMs >= prevMonthStartMs &&
          d.closedMs < curMonthStartMs
      )
      .reduce((sum, d) => sum + d.valueNum, 0)
      .toFixed(2)
  );

  const currentMonthCustomers = parsedCustomers.filter(
    (c) => c.createdMs !== null && c.createdMs >= curMonthStartMs && c.createdMs < endMs
  ).length;
  const prevMonthCustomers = parsedCustomers.filter(
    (c) => c.createdMs !== null && c.createdMs >= prevMonthStartMs && c.createdMs < curMonthStartMs
  ).length;

  const customersDelta = formatPercentDelta(currentMonthCustomers, prevMonthCustomers);
  const monthlyRevenueDelta = formatPercentDelta(currentMonthWonRevenue, prevMonthWonRevenue);
  const periodRevenueDelta = formatPercentDelta(periodSummary.totalRevenue, prevPeriodSummary.totalRevenue);
  const periodRevenue = periodSummary.totalRevenue;

  const enrichedFollowUps = followUps.map((f) => {
    const dueAt = f.due_at || null;
    const category = deriveFollowUpCategory({
      dueAt,
      fallbackCategory: f.category || 'upcoming',
      timezone: timeZone,
      now,
    });
    const completed = Boolean(f.completed);
    return {
      ...f,
      due_at: dueAt,
      due_at_local: dueAt ? formatDueAtLocalInput(dueAt, timeZone) : '',
      category,
      isOverdue: !completed && category === 'overdue',
      completed,
    };
  });

  const pendingFollowUps = enrichedFollowUps.filter((f) => !f.completed);
  const overdueCount = pendingFollowUps.filter((f) => f.category === 'overdue').length;

  const leadCounts = { New: 0, Contacted: 0, Interested: 0, Converted: 0, Lost: 0 };
  for (const l of parsedLeads) {
    if (leadCounts[l.status] !== undefined) leadCounts[l.status] += 1;
  }

  const totalLeads = parsedLeads.length;
  const convertedLeads = leadCounts.Converted;
  const conversionRate = totalLeads > 0 ? Number(((convertedLeads / totalLeads) * 100).toFixed(1)) : 0;

  return {
    range,
    startDate: rangeBounds.startDateIso,
    endDate: rangeBounds.endDateIso,
    timezone: timeZone,
    periodLabel: rangeBounds.periodLabel,
    currentMonthLabel: `${MONTH_LONG[today.month - 1]} ${today.year}`,
    kpis: {
      totalCustomers: parsedCustomers.length,
      totalLeads,
      newLeadsCount: leadCounts.New,
      activeDeals: forecast.openDealsCount,
      activeDealsValue: forecast.openPipelineValue,
      weightedPipelineValue: forecast.weightedForecast,
      totalExpectedRevenue: forecast.totalExpectedRevenue,
      convertedLeads,
      conversionRate,
      pendingFollowUps: pendingFollowUps.length,
      overdueFollowUps: overdueCount,
      monthlyRevenue: currentMonthWonRevenue,
      periodRevenue,
      periodRevenue6m: periodRevenue,
      periodLeads: periodSummary.totalLeads,
      periodConvertedLeads: periodSummary.convertedLeads,
      periodConversionRate: periodSummary.conversionRate,
      winRate: periodSummary.dealSummary.winRate,
      deltas: {
        customers: customersDelta,
        monthlyRevenue: monthlyRevenueDelta,
        periodRevenue: periodRevenueDelta,
      },
    },
    forecast,
    leadBreakdown: Object.entries(leadCounts).map(([stage, count]) => ({
      stage,
      count,
      percent: totalLeads > 0 ? Number(((count / totalLeads) * 100).toFixed(1)) : 0,
    })),
    monthlyPerformance: rangeBounds.buckets,
    recentActivities: activities,
    upcomingFollowUps: enrichedFollowUps.slice(0, 4),
  };
}

export function buildReportsPayload({ leadRows, dealRows, range: requestedRange, timezone, now = new Date() }) {
  const range = normalizeRange(requestedRange);
  const timeZone = resolveTimezone(timezone);

  const leads = leadRows.map((l) => ({
    ...l,
    createdMs: parseTimestampMs(l.created_at),
  }));

  const deals = dealRows.map((d) => ({
    ...d,
    valueNum: Number(d.value) || 0,
    probability: getEffectiveProbability(d.stage, d.probability),
    createdMs: parseTimestampMs(d.created_at),
    closedMs: parseTimestampMs(d.updated_at || d.created_at),
  }));

  const forecast = computePipelineForecast(deals);
  const bounds = computeRangeBounds(range, timeZone, now);
  const current = summarizeWindow(leads, deals, bounds.startMs, bounds.endMs);
  const previous = summarizeWindow(leads, deals, bounds.prevStartMs, bounds.prevEndMs);

  const leadDelta = formatPercentDelta(current.totalLeads, previous.totalLeads);
  const convertedDelta = formatCountDelta(current.convertedLeads, previous.convertedLeads, 'lead', 'leads');
  const rateDelta = formatRateDelta(current.conversionRate, previous.conversionRate, previous.totalLeads);
  const revenueDelta = formatPercentDelta(current.totalRevenue, previous.totalRevenue);

  const avgMonthlyRevenue =
    bounds.monthDivisor > 0 ? Math.round(current.totalRevenue / bounds.monthDivisor) : 0;

  // Populate monthly buckets strictly from actual records in the selected window
  const bucketMap = new Map(bounds.buckets.map((b) => [b.monthKey, b]));

  for (const l of current.leadsInWindow) {
    const p = getDateTimePartsInTz(new Date(l.createdMs), timeZone);
    const bucket = bucketMap.get(formatMonthKey(p.year, p.month));
    if (bucket) {
      bucket.newLeads += 1;
      if (l.status === 'Converted') {
        bucket.convertedLeads += 1;
      }
    }
  }

  for (const d of current.dealsCreatedInWindow) {
    const p = getDateTimePartsInTz(new Date(d.createdMs), timeZone);
    const bucket = bucketMap.get(formatMonthKey(p.year, p.month));
    if (bucket) {
      bucket.totalDeals += 1;
    }
  }

  for (const d of current.wonDealsInWindow) {
    const p = getDateTimePartsInTz(new Date(d.closedMs), timeZone);
    const bucket = bucketMap.get(formatMonthKey(p.year, p.month));
    if (bucket) {
      bucket.wonDeals += 1;
      bucket.revenue = Number((bucket.revenue + d.valueNum).toFixed(2));
    }
  }

  // Lead sources strictly for leads within the selected range
  const sourceMap = new Map([
    ['Referrals', 0],
    ['Website Form', 0],
    ['LinkedIn', 0],
    ['Cold Outreach', 0],
  ]);

  for (const l of current.leadsInWindow) {
    const rawSource = String(l.source || '').trim();
    const label = rawSource === 'Referral' ? 'Referrals' : rawSource || 'Other';
    sourceMap.set(label, (sourceMap.get(label) || 0) + 1);
  }

  const totalLeadRecords = current.totalLeads;
  const leadSources = Array.from(sourceMap.entries()).map(([name, count]) => ({
    name,
    count,
    percent: totalLeadRecords > 0 ? Number(((count / totalLeadRecords) * 100).toFixed(1)) : 0,
  }));

  return {
    range,
    timezone: timeZone,
    periodLabel: bounds.periodLabel,
    startDate: bounds.startDateIso,
    endDate: bounds.endDateIso,
    summary: {
      totalLeads: current.totalLeads,
      convertedLeads: current.convertedLeads,
      conversionRate: current.conversionRate,
      totalRevenue: current.totalRevenue,
      avgMonthlyRevenue,
      leadDelta: leadDelta.label,
      convertedDelta: convertedDelta.label,
      rateDelta: rateDelta.label,
      revenueDelta: revenueDelta.label,
      deltas: {
        leads: leadDelta,
        converted: convertedDelta,
        rate: rateDelta,
        revenue: revenueDelta,
      },
    },
    dealSummary: {
      ...current.dealSummary,
      openPipelineValue: forecast.openPipelineValue,
      weightedPipelineValue: forecast.weightedForecast,
      totalExpectedRevenue: forecast.totalExpectedRevenue,
    },
    forecast,
    monthlyPerformance: bounds.buckets,
    leadSources,
    totalLeadRecords,
  };
}

export async function getDashboardData({ workspaceId, timezone, range = '6m', now = new Date() }) {
  const [customers, leads, deals, followUps, activities] = await Promise.all([
    query('SELECT id, status, created_at FROM customers WHERE workspace_id = ?', [workspaceId]),
    query('SELECT id, status, source, estimated_value, created_at FROM leads WHERE workspace_id = ?', [workspaceId]),
    query('SELECT id, value, stage, probability, created_at, updated_at FROM deals WHERE workspace_id = ?', [workspaceId]),
    query(
      `SELECT id, title, contact_label AS contact, due_label AS datetime, due_at, category, notes, completed
       FROM follow_ups WHERE workspace_id = ?
       ORDER BY completed ASC, CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC, due_at ASC, id DESC`,
      [workspaceId]
    ),
    query(
      `SELECT id, type, title, subtitle, created_at
       FROM activities WHERE workspace_id = ? ORDER BY created_at DESC, id DESC LIMIT 8`,
      [workspaceId]
    ),
  ]);

  return buildDashboardPayload({ customers, leads, deals, followUps, activities, timezone, range, now });
}

export async function getRecentActivities({ workspaceId }) {
  const rows = await query(
    `SELECT id, type, title, subtitle, created_at
     FROM activities WHERE workspace_id = ?
     ORDER BY created_at DESC, id DESC LIMIT 40`,
    [workspaceId]
  );
  return { activities: rows };
}

export async function getReportsData({ workspaceId, timezone, range, now = new Date() }) {
  const [leadRows, dealRows] = await Promise.all([
    query(
      `SELECT id, source, estimated_value, status, created_at
       FROM leads
       WHERE workspace_id = ?`,
      [workspaceId]
    ),
    query(
      `SELECT id, value, stage, probability, created_at, updated_at
       FROM deals
       WHERE workspace_id = ?`,
      [workspaceId]
    ),
  ]);

  return buildReportsPayload({ leadRows, dealRows, range, timezone, now });
}
