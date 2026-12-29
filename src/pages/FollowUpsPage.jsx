import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Search,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CalendarCheck2,
  Pencil,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
];

const EMPTY_FORM = {
  id: null,
  title: '',
  contact: '',
  dueAt: '',
  datetime: '',
  category: 'upcoming',
  notes: '',
  isLegacy: false,
};

export function FollowUpsPage({ user, onFollowUpsChanged }) {
  const [followUps, setFollowUps] = useState([]);
  const [timezone, setTimezone] = useState(user?.workspace?.timezone || 'UTC');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/follow-ups');
      const items = res.followUps || [];
      setFollowUps(items);
      if (res.timezone) setTimezone(res.timezone);
      if (onFollowUpsChanged) {
        onFollowUpsChanged(items.filter((f) => !f.completed).length);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [onFollowUpsChanged]);

  useEffect(() => {
    loadFollowUps();
  }, [loadFollowUps]);

  const overdueCount = followUps.filter((f) => !f.completed && f.category === 'overdue').length;
  const upcomingCount = followUps.filter((f) => !f.completed && f.category !== 'overdue').length;
  const completedCount = followUps.filter((f) => f.completed).length;

  const filtered = followUps.filter((f) => {
    const q = search.trim().toLowerCase();
    const matchesQ = !q || [f.title, f.contact, f.notes].some((t) => String(t || '').toLowerCase().includes(q));
    if (!matchesQ) return false;
    if (activeFilter === 'all') return true;
    if (activeFilter === 'completed') return f.completed;
    return !f.completed && f.category === activeFilter;
  });

  const handleToggle = async (item) => {
    const nextCompleted = !item.completed;
    const optimistic = followUps.map((f) => (f.id === item.id ? { ...f, completed: nextCompleted } : f));
    setFollowUps(optimistic);
    if (onFollowUpsChanged) {
      onFollowUpsChanged(optimistic.filter((f) => !f.completed).length);
    }
    try {
      await api.patch(`/api/follow-ups/${item.id}/toggle`, { completed: nextCompleted });
    } catch (err) {
      setError(err.message);
      loadFollowUps();
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/follow-ups/${deleteTarget.id}`);
      const next = followUps.filter((f) => f.id !== deleteTarget.id);
      setFollowUps(next);
      if (onFollowUpsChanged) {
        onFollowUpsChanged(next.filter((f) => !f.completed).length);
      }
      setDeleteTarget(null);
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const openAddModal = () => {
    setFormError('');
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setFormError('');
    setForm({
      id: item.id,
      title: item.title || '',
      contact: item.contact || '',
      dueAt: item.due_at_local || '',
      datetime: item.datetime || '',
      category: item.category || 'upcoming',
      notes: item.notes || '',
      isLegacy: !item.due_at,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        title: form.title,
        contact: form.contact,
        notes: form.notes,
        category: form.category,
      };

      if (form.dueAt) {
        payload.dueAt = form.dueAt;
      } else if (form.datetime) {
        payload.datetime = form.datetime;
      } else {
        setFormError('Please select a due date and time.');
        setSaving(false);
        return;
      }

      if (form.id) {
        await api.put(`/api/follow-ups/${form.id}`, payload);
      } else {
        await api.post('/api/follow-ups', payload);
      }
      setModalOpen(false);
      setForm(EMPTY_FORM);
      await loadFollowUps();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface">
              Follow-up management
            </h1>
            <span className="font-mono text-xs px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant">
              {timezone}
            </span>
          </div>
          <p className="text-sm text-on-surface-variant">
            Schedule timezone-aware reminders, edit due dates, and track overdue tasks automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>Add reminder</span>
        </button>
      </header>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <section aria-label="Follow-up summary" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Overdue</p>
            <p className="font-headline text-[22px] leading-7 font-semibold text-error tabular-nums mt-0.5">
              {overdueCount}
            </p>
          </div>
          <span className="w-10 h-10 rounded-lg bg-error-container text-on-error-container inline-flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </span>
        </article>

        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Due today &amp; upcoming</p>
            <p className="font-headline text-[22px] leading-7 font-semibold text-on-surface tabular-nums mt-0.5">
              {upcomingCount}
            </p>
          </div>
          <span className="w-10 h-10 rounded-lg bg-warning-container text-on-warning-container inline-flex items-center justify-center">
            <CalendarClock className="w-5 h-5" aria-hidden="true" />
          </span>
        </article>

        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-on-surface-variant">Completed</p>
            <p className="font-headline text-[22px] leading-7 font-semibold text-success tabular-nums mt-0.5">
              {completedCount}
            </p>
          </div>
          <span className="w-10 h-10 rounded-lg bg-success-container text-on-success-container inline-flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </span>
        </article>
      </section>

      {/* Filter & Search Bar */}
      <section
        aria-label="Filter follow-ups"
        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter follow-up tasks">
          {FILTERS.map((f) => {
            const active = activeFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setActiveFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="relative flex items-center w-full lg:w-72">
          <Search className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search follow-ups by contact or note"
            placeholder="Search contact or note..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
          />
        </div>
      </section>

      {/* Follow-up List */}
      <section aria-label="Follow-up reminders list" className="flex flex-col gap-3">
        {loading ? (
          <div className="py-12 text-center text-sm text-on-surface-variant">Loading follow-ups...</div>
        ) : filtered.length === 0 ? (
          <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-8 text-center flex flex-col items-center gap-3">
            <span className="w-12 h-12 rounded-full bg-surface-container-low text-on-surface-variant inline-flex items-center justify-center">
              <CalendarCheck2 className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-headline text-lg font-semibold text-on-surface">No follow-ups found</h2>
              <p className="text-sm text-on-surface-variant">
                Try another filter or schedule a new reminder for your leads.
              </p>
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {filtered.map((item) => (
              <li
                key={item.id}
                className={`${
                  item.completed ? 'bg-surface-container-low' : 'bg-surface-container-lowest'
                } border border-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={item.completed}
                    onChange={() => handleToggle(item)}
                    aria-label={`Mark ${item.title} completed`}
                    className="mt-1 w-4 h-4 rounded-sm border-outline accent-primary shrink-0"
                  />
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className={`text-sm font-semibold text-on-surface ${
                          item.completed ? 'line-through opacity-70' : ''
                        }`}
                      >
                        {item.title}
                      </h3>
                      <StatusBadge status={item.completed ? 'completed' : item.category} />
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {item.contact} · <span className="font-mono">{item.datetime}</span>
                      {!item.due_at && (
                        <span className="ml-2 text-[11px] text-outline">(unscheduled date)</span>
                      )}
                    </p>
                    <p className="text-sm text-on-surface-variant">{item.notes}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleToggle(item)}
                    className="px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    {item.completed ? 'Reopen' : 'Mark completed'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    aria-label={`Edit ${item.title}`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary transition-colors"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Delete ${item.title}`}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-error-container hover:text-error transition-colors"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal
        open={modalOpen}
        title={form.id ? 'Edit follow-up reminder' : 'Add follow-up reminder'}
        subtitle={`Scheduled in workspace timezone (${timezone})`}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {formError && (
            <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs font-medium text-on-surface">Task title</span>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Send revised Q1 retainer proposal"
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Contact &amp; company</span>
              <input
                type="text"
                required
                value={form.contact}
                onChange={(e) => setForm({ ...form, contact: e.target.value })}
                placeholder="Dr. Elena Rostova · Oakridge Dental"
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Due date &amp; time ({timezone})</span>
              <input
                type="datetime-local"
                required={!form.isLegacy}
                value={form.dueAt}
                onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface font-mono text-sm focus:border-primary"
              />
            </label>
            {form.isLegacy && !form.dueAt && (
              <>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface">Legacy schedule label</span>
                  <input
                    type="text"
                    value={form.datetime}
                    onChange={(e) => setForm({ ...form, datetime: e.target.value })}
                    className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface">Fallback status</span>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
                  >
                    <option value="today">Today</option>
                    <option value="upcoming">Upcoming</option>
                    <option value="overdue">Overdue</option>
                  </select>
                </label>
              </>
            )}
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs font-medium text-on-surface">Follow-up notes</span>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Confirm design milestones and payment schedule."
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              />
            </label>
          </div>
          <p className="text-xs text-on-surface-variant">
            Status (Overdue / Today / Upcoming) is computed automatically from the scheduled date in {timezone}.
          </p>
          <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save reminder'}
            </button>
          </footer>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete follow-up?"
        message={`This will permanently remove "${deleteTarget?.title || 'this reminder'}" from your follow-up list.`}
        confirmLabel="Delete reminder"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
