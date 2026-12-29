import {
  resolveTimezone,
  getDateTimePartsInTz,
  normalizeCalendarDate,
  zonedStartOfDayUtcMs,
  parseTimestampMs,
} from '../services/analyticsService.js';

const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/;
const EXPLICIT_TZ_RE = /(Z|[+-]\d{2}:\d{2})$/i;

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Converts a local datetime string ("YYYY-MM-DDTHH:mm") interpreted in the
 * given IANA timezone, OR an ISO string with explicit offset/Z, into a UTC ISO string.
 */
export function parseDueAtToUtcIso(raw, timeZone) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return { ok: true, value: null };
  }
  const str = String(raw).trim();
  const tz = resolveTimezone(timeZone);

  if (EXPLICIT_TZ_RE.test(str)) {
    const ms = Date.parse(str);
    if (Number.isNaN(ms)) {
      return { ok: false, error: 'Please provide a valid follow-up due date and time.' };
    }
    return { ok: true, value: new Date(ms).toISOString() };
  }

  const m = LOCAL_DATETIME_RE.exec(str);
  if (!m) {
    return { ok: false, error: 'Due date/time must be in YYYY-MM-DDTHH:mm or ISO-8601 format.' };
  }

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] ? Number(m[6]) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return { ok: false, error: 'Please provide a valid calendar date and time.' };
  }

  const checkDate = new Date(Date.UTC(year, month - 1, day));
  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() + 1 !== month ||
    checkDate.getUTCDate() !== day
  ) {
    return { ok: false, error: 'Please provide a valid calendar date.' };
  }

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  const offsetAt = (ms) => {
    const p = getDateTimePartsInTz(new Date(ms), tz);
    const localAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    return localAsUtc - ms;
  };
  const firstPass = targetAsUtc - offsetAt(targetAsUtc);
  const resolvedMs = targetAsUtc - offsetAt(firstPass);
  return { ok: true, value: new Date(resolvedMs).toISOString() };
}

export function formatDueAtLocalInput(isoUtc, timeZone) {
  const ms = parseTimestampMs(isoUtc);
  if (ms === null) return '';
  const tz = resolveTimezone(timeZone);
  const p = getDateTimePartsInTz(new Date(ms), tz);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function formatDueLabelInTz(isoUtc, timeZone) {
  const ms = parseTimestampMs(isoUtc);
  if (ms === null) return '';
  const tz = resolveTimezone(timeZone);
  const datePart = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ms));
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(ms));
  return `${datePart} · ${timePart}`;
}

/**
 * Derives overdue / today / upcoming strictly from due_at in the workspace timezone.
 * Legacy rows with due_at == null safely fall back to their stored category.
 */
export function deriveFollowUpCategory({ dueAt, fallbackCategory = 'upcoming', timezone, now = new Date() }) {
  const dueMs = parseTimestampMs(dueAt);
  if (dueMs === null) {
    return fallbackCategory || 'upcoming';
  }
  const tz = resolveTimezone(timezone);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const today = getDateTimePartsInTz(new Date(nowMs), tz);
  const tomorrow = normalizeCalendarDate(today.year, today.month, today.day + 1);
  const tomorrowStartMs = zonedStartOfDayUtcMs(tomorrow.year, tomorrow.month, tomorrow.day, tz);

  if (dueMs < nowMs) return 'overdue';
  if (dueMs < tomorrowStartMs) return 'today';
  return 'upcoming';
}

export function enrichFollowUpRow(row, timezone, now = new Date()) {
  const tz = resolveTimezone(timezone);
  const completed = Boolean(row.completed);
  const dueAt = row.due_at || null;
  const effectiveCategory = deriveFollowUpCategory({
    dueAt,
    fallbackCategory: row.category || 'upcoming',
    timezone: tz,
    now,
  });
  return {
    id: row.id,
    title: row.title,
    contact: row.contact ?? row.contact_label,
    datetime: row.datetime ?? row.due_label,
    due_at: dueAt,
    due_at_local: dueAt ? formatDueAtLocalInput(dueAt, tz) : '',
    category: effectiveCategory,
    isOverdue: !completed && effectiveCategory === 'overdue',
    notes: row.notes || '',
    completed,
    customer_id: row.customer_id ?? null,
    lead_id: row.lead_id ?? null,
    created_at: row.created_at,
  };
}
