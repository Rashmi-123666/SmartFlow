import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDueAtToUtcIso,
  formatDueAtLocalInput,
  deriveFollowUpCategory,
  enrichFollowUpRow,
} from '../../server/utils/scheduling.js';

describe('timezone-aware follow-up scheduling unit tests', () => {
  it('converts local datetime inputs accurately across Asia/Kolkata and America/Los_Angeles DST', () => {
    // Asia/Kolkata is UTC+05:30 (no DST)
    const kolkata = parseDueAtToUtcIso('2026-06-15T15:30', 'Asia/Kolkata');
    assert.equal(kolkata.ok, true);
    assert.equal(kolkata.value, '2026-06-15T10:00:00.000Z');
    assert.equal(formatDueAtLocalInput(kolkata.value, 'Asia/Kolkata'), '2026-06-15T15:30');

    // America/Los_Angeles PDT (UTC-07:00) in summer vs PST (UTC-08:00) in winter
    const pdt = parseDueAtToUtcIso('2026-07-10T09:00', 'America/Los_Angeles');
    assert.equal(pdt.ok, true);
    assert.equal(pdt.value, '2026-07-10T16:00:00.000Z');

    const pst = parseDueAtToUtcIso('2026-01-10T09:00', 'America/Los_Angeles');
    assert.equal(pst.ok, true);
    assert.equal(pst.value, '2026-01-10T17:00:00.000Z');

    // Explicit ISO offsets
    const explicit = parseDueAtToUtcIso('2026-05-01T10:00:00+05:30', 'UTC');
    assert.equal(explicit.ok, true);
    assert.equal(explicit.value, '2026-05-01T04:30:00.000Z');
  });

  it('rejects invalid calendar dates and malformed formats', () => {
    assert.equal(parseDueAtToUtcIso('2026-02-30T10:00', 'UTC').ok, false);
    assert.equal(parseDueAtToUtcIso('tomorrow morning', 'UTC').ok, false);
    assert.deepEqual(parseDueAtToUtcIso('', 'UTC'), { ok: true, value: null });
  });

  it('derives overdue / today / upcoming relative to workspace timezone and preserves legacy null fallback', () => {
    // 2026-12-26T18:00:00Z is:
    // - 2026-12-26 18:00 in UTC (6 hours left in day)
    // - 2026-12-26 23:30 in Asia/Kolkata (30 minutes left in day)
    const now = new Date('2026-12-26T18:00:00.000Z');

    // 2026-12-26T20:00:00Z is 2026-12-26 20:00 UTC (today), but 2026-12-27 01:30 IST (upcoming)
    assert.equal(
      deriveFollowUpCategory({ dueAt: '2026-12-26T20:00:00.000Z', timezone: 'UTC', now }),
      'today'
    );
    assert.equal(
      deriveFollowUpCategory({ dueAt: '2026-12-26T20:00:00.000Z', timezone: 'Asia/Kolkata', now }),
      'upcoming'
    );
    assert.equal(
      deriveFollowUpCategory({ dueAt: '2026-12-26T17:59:00.000Z', timezone: 'UTC', now }),
      'overdue'
    );

    // Legacy row without due_at keeps fallback category safely
    const legacy = enrichFollowUpRow(
      {
        id: 1,
        title: 'Legacy reminder',
        contact_label: 'Alice',
        due_label: 'Dec 28 · 9:00 AM',
        due_at: null,
        category: 'upcoming',
        completed: 0,
      },
      'Asia/Kolkata',
      now
    );
    assert.equal(legacy.category, 'upcoming');
    assert.equal(legacy.due_at, null);
    assert.equal(legacy.due_at_local, '');
  });
});
