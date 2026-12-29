import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Trash2,
  UserCheck,
  Download,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Kanban,
  CalendarClock,
} from 'lucide-react';
import { api } from '../services/api';
import { formatCurrency, formatRelativeTime } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';

const STATUS_FILTERS = ['all', 'New', 'Contacted', 'Interested', 'Converted', 'Lost'];
const SOURCE_FILTERS = ['all', 'Website Form', 'Referral', 'LinkedIn', 'Cold Outreach'];
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

const EMPTY_FORM = {
  id: null,
  name: '',
  company: '',
  email: '',
  source: 'Website Form',
  value: '',
  status: 'New',
  notes: '',
};

function SortIcon({ active, dir }) {
  if (!active) return <ArrowUpDown className="w-3.5 h-3.5 text-outline" aria-hidden="true" />;
  return dir === 'asc' ? (
    <ArrowUp className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
  ) : (
    <ArrowDown className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
  );
}

export function LeadsPage({ user, initialSearch = '', openAddTrigger = 0, onConsumeAddTrigger }) {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [activeStatus, setActiveStatus] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [sortBy, setSortBy] = useState('id');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });

  const [detailLead, setDetailLead] = useState(null);
  const [timeline, setTimeline] = useState({ activities: [], deals: [], followUps: [] });
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [convertingId, setConvertingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const currency = user?.workspace?.currency || 'USD';

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (initialSearch) {
      setSearchInput(initialSearch);
      setSearch(initialSearch.trim());
      setPage(1);
    }
  }, [initialSearch]);

  const buildQueryString = useCallback(
    (includePaging = true) => {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (activeStatus !== 'all') params.set('status', activeStatus);
      if (sourceFilter !== 'all') params.set('source', sourceFilter);
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      if (includePaging) {
        params.set('page', String(page));
        params.set('limit', String(limit));
      }
      return params.toString();
    },
    [search, activeStatus, sourceFilter, sortBy, sortDir, page, limit]
  );

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/api/leads?${buildQueryString(true)}`);
      setLeads(res.leads || []);
      if (res.pagination) setPagination(res.pagination);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    if (openAddTrigger > 0) {
      setFormError('');
      setForm(EMPTY_FORM);
      setFormOpen(true);
      if (onConsumeAddTrigger) onConsumeAddTrigger();
    }
  }, [openAddTrigger, onConsumeAddTrigger]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir(column === 'value' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      await api.downloadCsv(`/api/leads/export?${buildQueryString(false)}`, 'leads-export.csv');
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const openDetails = async (lead) => {
    setDetailLead(lead);
    setTimeline({ activities: [], deals: [], followUps: [] });
    setTimelineError('');
    setTimelineLoading(true);
    try {
      const res = await api.get(`/api/leads/${lead.id}/timeline`);
      setTimeline({
        activities: res.activities || [],
        deals: res.deals || [],
        followUps: res.followUps || [],
      });
    } catch (err) {
      setTimelineError(err.message);
    } finally {
      setTimelineLoading(false);
    }
  };

  const openAdd = () => {
    setFormError('');
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (lead) => {
    setFormError('');
    setForm({
      id: lead.id,
      name: lead.name || '',
      company: lead.company || '',
      email: lead.email || '',
      source: lead.source || 'Website Form',
      value: lead.value ?? '',
      status: lead.status || 'New',
      notes: lead.notes || '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    const numValue = Number(form.value);
    if (!Number.isFinite(numValue) || numValue < 0) {
      setFormError('Deal value must be a non-negative number.');
      return;
    }
    setSaving(true);
    try {
      const payload = { ...form, value: numValue };
      if (form.id) {
        await api.put(`/api/leads/${form.id}`, payload);
      } else {
        await api.post('/api/leads', payload);
      }
      setFormOpen(false);
      await loadLeads();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/leads/${deleteTarget.id}`);
      setDeleteTarget(null);
      await loadLeads();
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleConvert = async (lead) => {
    setConvertingId(lead.id);
    setError('');
    setNotice('');
    try {
      await api.post(`/api/leads/${lead.id}/convert`);
      setNotice(`${lead.name} (${lead.company}) converted to a customer in Onboarding.`);
      setDetailLead(null);
      await loadLeads();
    } catch (err) {
      setError(err.message);
    } finally {
      setConvertingId(null);
    }
  };

  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(pagination.total, pagination.page * pagination.limit);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface">
            Lead management
          </h1>
          <p className="text-sm text-on-surface-variant">
            Qualify incoming prospects, track lead statuses, and convert opportunities into customers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExport}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-[17px] h-[17px]" aria-hidden="true" />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
            <span>Add lead</span>
          </button>
        </div>
      </header>

      {notice && (
        <div role="status" className="p-3 rounded-lg bg-success-container text-on-success-container text-sm">
          {notice}
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">
          {error}
        </div>
      )}

      {/* Search, Source & Status Filter Controls */}
      <section
        aria-label="Search and filter leads"
        className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col gap-3"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex items-center w-full md:w-80">
            <Search className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search leads by name, company, or source"
              placeholder="Search lead, company, or source..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface placeholder:text-outline text-sm focus:border-primary"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="lead-source-filter" className="text-xs font-medium text-on-surface-variant">
              Source:
            </label>
            <select
              id="lead-source-filter"
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            >
              {SOURCE_FILTERS.map((src) => (
                <option key={src} value={src}>
                  {src === 'all' ? 'All sources' : src}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by lead status">
          {STATUS_FILTERS.map((st) => {
            const active = activeStatus === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setActiveStatus(st);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {st === 'all' ? 'All' : st}
              </button>
            );
          })}
        </div>
      </section>

      {/* Leads Table */}
      <section aria-label="Leads directory">
        <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant/60">
                  {[
                    { key: 'name', label: 'Lead name', align: 'left' },
                    { key: 'company', label: 'Company', align: 'left' },
                    { key: 'source', label: 'Source', align: 'left' },
                    { key: 'value', label: 'Est. value', align: 'right' },
                    { key: 'status', label: 'Status', align: 'left' },
                  ].map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      className={`px-4 py-3.5 text-xs font-medium text-on-surface-variant whitespace-nowrap ${
                        col.align === 'right' ? 'text-right' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-on-surface transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        <SortIcon active={sortBy === col.key} dir={sortDir} />
                      </button>
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3.5 text-xs font-medium text-on-surface-variant text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-on-surface-variant">
                      Loading leads...
                    </td>
                  </tr>
                ) : leads.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-sm text-on-surface-variant">
                      No leads match your current filter.
                    </td>
                  </tr>
                ) : (
                  leads.map((l) => (
                    <tr key={l.id} className="hover:bg-surface-container-low/60 transition-colors">
                      <td className="px-4 py-3.5 text-sm font-medium text-on-surface whitespace-nowrap">{l.name}</td>
                      <td className="px-4 py-3.5 text-sm text-on-surface-variant whitespace-nowrap">{l.company}</td>
                      <td className="px-4 py-3.5 text-sm text-on-surface-variant whitespace-nowrap">{l.source}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-on-surface text-right tabular-nums whitespace-nowrap">
                        {formatCurrency(l.value, currency)}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge status={l.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => openDetails(l)}
                            aria-label={`View ${l.name}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary transition-colors"
                          >
                            <Eye className="w-[17px] h-[17px]" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(l)}
                            aria-label={`Edit ${l.name}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-primary transition-colors"
                          >
                            <Pencil className="w-[17px] h-[17px]" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(l)}
                            aria-label={`Delete ${l.name}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:bg-error-container hover:text-error transition-colors"
                          >
                            <Trash2 className="w-[17px] h-[17px]" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <footer className="px-4 py-3 border-t border-outline-variant/50 bg-surface-container-low/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-on-surface-variant">
            <div className="flex items-center gap-3">
              <span className="tabular-nums">
                Showing {rangeStart}–{rangeEnd} of {pagination.total}
              </span>
              <label className="inline-flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label="Rows per page"
                  className="px-2 py-1 rounded-md bg-surface-container-lowest border border-outline-variant text-on-surface text-xs"
                >
                  {PAGE_SIZE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <span className="tabular-nums">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low disabled:opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </footer>
        </div>
      </section>

      {/* Lead Details & Activity Timeline Modal */}
      <Modal
        open={Boolean(detailLead)}
        title={detailLead?.name || 'Lead details'}
        subtitle={detailLead?.company}
        onClose={() => setDetailLead(null)}
        maxWidth="max-w-2xl"
      >
        {detailLead && (
          <div className="flex flex-col gap-5">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <dt className="text-xs text-on-surface-variant">Email</dt>
                <dd className="text-sm text-on-surface mt-0.5 break-all">{detailLead.email}</dd>
              </div>
              <div>
                <dt className="text-xs text-on-surface-variant">Source</dt>
                <dd className="text-sm text-on-surface mt-0.5">{detailLead.source}</dd>
              </div>
              <div>
                <dt className="text-xs text-on-surface-variant">Estimated value</dt>
                <dd className="font-mono text-sm text-on-surface mt-0.5 tabular-nums">
                  {formatCurrency(detailLead.value, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-on-surface-variant">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={detailLead.status} />
                </dd>
              </div>
            </dl>
            <div className="p-3 rounded-lg bg-surface-container-low border border-outline-variant/40">
              <p className="text-xs text-on-surface-variant mb-1">Notes</p>
              <p className="text-sm text-on-surface">{detailLead.notes || 'No notes recorded.'}</p>
            </div>

            {/* Activity Timeline Section */}
            <div className="flex flex-col gap-3 pt-2 border-t border-outline-variant/40">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" aria-hidden="true" />
                <h3 className="font-headline text-sm font-semibold text-on-surface">Activity timeline</h3>
              </div>

              {timelineError && (
                <p role="alert" className="text-xs text-error">
                  {timelineError}
                </p>
              )}

              {timelineLoading ? (
                <p className="text-xs text-on-surface-variant py-3">Loading lead history...</p>
              ) : (
                <div className="flex flex-col gap-4 max-h-64 overflow-y-auto pr-1">
                  {timeline.activities.length === 0 &&
                  timeline.deals.length === 0 &&
                  timeline.followUps.length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-2">
                      No recorded activities, linked deals, or follow-ups yet.
                    </p>
                  ) : (
                    <>
                      {timeline.activities.length > 0 && (
                        <ul className="flex flex-col gap-2">
                          {timeline.activities.map((a) => (
                            <li
                              key={a.id}
                              className="p-2.5 rounded-lg bg-surface-container-low border border-outline-variant/40 flex items-start justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-on-surface">{a.title}</p>
                                {a.subtitle && (
                                  <p className="text-xs text-on-surface-variant mt-0.5">{a.subtitle}</p>
                                )}
                              </div>
                              <span className="font-mono text-[11px] text-on-surface-variant shrink-0 tabular-nums">
                                {formatRelativeTime(a.created_at)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      {timeline.deals.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <p className="text-xs font-medium text-on-surface-variant inline-flex items-center gap-1.5">
                            <Kanban className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Linked deals ({timeline.deals.length})</span>
                          </p>
                          <ul className="flex flex-col gap-1.5">
                            {timeline.deals.map((d) => (
                              <li
                                key={d.id}
                                className="px-3 py-2 rounded-lg border border-outline-variant/40 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <span className="font-medium text-on-surface">{d.company}</span>
                                <div className="flex items-center gap-2">
                                  <span className="font-mono tabular-nums text-on-surface-variant">
                                    {formatCurrency(d.value, currency)} · {d.probability}%
                                  </span>
                                  <StatusBadge status={d.stage} />
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {timeline.followUps.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <p className="text-xs font-medium text-on-surface-variant inline-flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Linked follow-ups ({timeline.followUps.length})</span>
                          </p>
                          <ul className="flex flex-col gap-1.5">
                            {timeline.followUps.map((f) => (
                              <li
                                key={f.id}
                                className="px-3 py-2 rounded-lg border border-outline-variant/40 flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className={f.completed ? 'line-through text-on-surface-variant' : 'font-medium text-on-surface'}>
                                    {f.title}
                                  </span>
                                  <span className="text-on-surface-variant ml-2 font-mono">{f.datetime}</span>
                                </div>
                                <StatusBadge status={f.completed ? 'completed' : f.category} />
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>

            <footer className="pt-3 border-t border-outline-variant/40 flex flex-wrap justify-between gap-2">
              <div>
                {!detailLead.converted_customer_id && detailLead.status !== 'Lost' && (
                  <button
                    type="button"
                    disabled={convertingId === detailLead.id}
                    onClick={() => handleConvert(detailLead)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
                  >
                    <UserCheck className="w-4 h-4" aria-hidden="true" />
                    <span>{convertingId === detailLead.id ? 'Converting...' : 'Convert to customer'}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailLead(null)}
                className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low text-sm font-medium"
              >
                Close
              </button>
            </footer>
          </div>
        )}
      </Modal>

      {/* Add / Edit Lead Modal */}
      <Modal open={formOpen} title={form.id ? 'Edit lead' : 'Add lead'} onClose={() => setFormOpen(false)}>
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {formError && (
            <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Lead name</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Priya Nair"
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Company</span>
              <input
                type="text"
                required
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="Summit Solar Co."
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Email</span>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="priya@summitsolar.co"
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Source</span>
              <select
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              >
                <option value="Website Form">Website Form</option>
                <option value="Referral">Referral</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="Cold Outreach">Cold Outreach</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Deal value</span>
              <input
                type="number"
                required
                min="0"
                step="100"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                placeholder="8500"
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface font-mono text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Lead status</span>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              >
                <option value="New">New</option>
                <option value="Contacted">Contacted</option>
                <option value="Interested">Interested</option>
                <option value="Converted">Converted</option>
                <option value="Lost">Lost</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Notes</span>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Requested Q1 SEO audit and landing page redesign."
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
            />
          </label>
          <footer className="pt-3 border-t border-outline-variant/40 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save lead'}
            </button>
          </footer>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete lead?"
        message={`This will permanently remove ${deleteTarget?.name || 'this lead'} (${deleteTarget?.company || ''}) from your workspace.`}
        confirmLabel="Delete lead"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
