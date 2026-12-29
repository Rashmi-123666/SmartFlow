import React, { useEffect, useState, useCallback } from 'react';
import { Plus, GripVertical, Trash2, Pencil } from 'lucide-react';
import { api } from '../services/api';
import { formatCurrency } from '../utils/format';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { ConfirmDialog } from '../components/ConfirmDialog';

const STAGES = ['New', 'Contacted', 'Qualified', 'Proposal Sent', 'Won', 'Lost'];

const STAGE_DEFAULT_PROBABILITY = {
  New: 10,
  Contacted: 25,
  Qualified: 50,
  'Proposal Sent': 75,
  Won: 100,
  Lost: 0,
};

const EMPTY_FORM = {
  id: null,
  customer: '',
  company: '',
  value: '',
  stage: 'New',
  probability: 10,
};

function computeLocalForecast(deals) {
  let openPipelineValue = 0;
  let weightedForecast = 0;
  let wonValue = 0;
  let lostValue = 0;
  let openDealsCount = 0;
  let wonDealsCount = 0;
  let lostDealsCount = 0;

  for (const d of deals) {
    const val = Number(d.value || 0);
    if (d.stage === 'Won') {
      wonDealsCount += 1;
      wonValue += val;
    } else if (d.stage === 'Lost') {
      lostDealsCount += 1;
      lostValue += val;
    } else {
      const prob = Number.isFinite(Number(d.probability))
        ? Number(d.probability)
        : STAGE_DEFAULT_PROBABILITY[d.stage] ?? 10;
      openDealsCount += 1;
      openPipelineValue += val;
      weightedForecast += (val * prob) / 100;
    }
  }

  weightedForecast = Math.round(weightedForecast * 100) / 100;
  return {
    openDealsCount,
    openPipelineValue: Math.round(openPipelineValue * 100) / 100,
    weightedForecast,
    wonDealsCount,
    wonValue: Math.round(wonValue * 100) / 100,
    lostDealsCount,
    lostValue: Math.round(lostValue * 100) / 100,
    totalExpectedRevenue: Math.round((wonValue + weightedForecast) * 100) / 100,
  };
}

export function PipelinePage({ user }) {
  const [deals, setDeals] = useState([]);
  const [forecast, setForecast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draggedId, setDraggedId] = useState(null);
  const [hoverStage, setHoverStage] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const currency = user?.workspace?.currency || 'USD';

  const loadDeals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/deals');
      const items = res.deals || [];
      setDeals(items);
      setForecast(res.forecast || computeLocalForecast(items));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeals();
  }, [loadDeals]);

  const moveDealToStage = async (dealId, targetStage) => {
    const deal = deals.find((d) => d.id === dealId);
    if (!deal || deal.stage === targetStage) return;

    const nextProb = STAGE_DEFAULT_PROBABILITY[targetStage] ?? deal.probability ?? 10;
    const optimisticDeals = deals.map((d) =>
      d.id === dealId
        ? {
            ...d,
            stage: targetStage,
            probability: nextProb,
            weightedValue: Math.round(((Number(d.value || 0) * nextProb) / 100) * 100) / 100,
          }
        : d
    );
    setDeals(optimisticDeals);
    setForecast(computeLocalForecast(optimisticDeals));
    try {
      const res = await api.patch(`/api/deals/${dealId}/stage`, { stage: targetStage });
      if (res?.deal) {
        const synced = deals.map((d) => (d.id === dealId ? res.deal : d));
        setDeals(synced);
        setForecast(computeLocalForecast(synced));
      } else {
        await loadDeals();
      }
    } catch (err) {
      setError(err.message);
      await loadDeals();
    }
  };

  const handleConfirmDeleteDeal = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/deals/${deleteTarget.id}`);
      const remaining = deals.filter((d) => d.id !== deleteTarget.id);
      setDeals(remaining);
      setForecast(computeLocalForecast(remaining));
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

  const openEditModal = (deal) => {
    setFormError('');
    setForm({
      id: deal.id,
      customer: deal.customer || '',
      company: deal.company || '',
      value: deal.value ?? '',
      stage: deal.stage || 'New',
      probability:
        deal.stage === 'Won'
          ? 100
          : deal.stage === 'Lost'
          ? 0
          : deal.probability ?? STAGE_DEFAULT_PROBABILITY[deal.stage] ?? 10,
    });
    setModalOpen(true);
  };

  const handleStageChangeInForm = (nextStage) => {
    const defaultProb = STAGE_DEFAULT_PROBABILITY[nextStage] ?? 10;
    setForm((prev) => ({
      ...prev,
      stage: nextStage,
      probability: defaultProb,
    }));
  };

  const handleSaveDeal = async (e) => {
    e.preventDefault();
    setFormError('');
    const numValue = Number(form.value);
    if (!Number.isFinite(numValue) || numValue < 0) {
      setFormError('Deal value must be a non-negative number.');
      return;
    }

    const isClosed = form.stage === 'Won' || form.stage === 'Lost';
    const numProb = isClosed ? (form.stage === 'Won' ? 100 : 0) : Number(form.probability);
    if (!Number.isInteger(numProb) || numProb < 0 || numProb > 100) {
      setFormError('Probability must be a whole number between 0 and 100.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customer: form.customer,
        company: form.company,
        value: numValue,
        stage: form.stage,
        probability: numProb,
      };
      if (form.id) {
        await api.put(`/api/deals/${form.id}`, payload);
      } else {
        await api.post('/api/deals', payload);
      }
      setModalOpen(false);
      setForm(EMPTY_FORM);
      await loadDeals();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const activeForecast = forecast || computeLocalForecast(deals);
  const isClosedStageInForm = form.stage === 'Won' || form.stage === 'Lost';

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-[28px] leading-9 font-semibold text-on-surface">
            Sales pipeline
          </h1>
          <p className="text-sm text-on-surface-variant">
            Drag deal cards across stages or edit probabilities to update weighted revenue forecasts.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-medium transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
          <span>Add deal</span>
        </button>
      </header>

      {error && (
        <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-sm">
          {error}
        </div>
      )}

      {/* Weighted Forecast Summary Strip */}
      <section aria-label="Pipeline forecast summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col gap-1">
          <p className="text-xs font-medium text-on-surface-variant">Open pipeline ({activeForecast.openDealsCount})</p>
          <p className="font-headline text-[22px] leading-7 font-semibold text-on-surface tabular-nums">
            {formatCurrency(activeForecast.openPipelineValue, currency)}
          </p>
        </article>
        <article className="bg-surface-container-lowest border border-primary/40 rounded-xl p-4 shadow-sm flex flex-col gap-1">
          <p className="text-xs font-medium text-primary">Weighted forecast</p>
          <p className="font-headline text-[22px] leading-7 font-semibold text-primary tabular-nums">
            {formatCurrency(activeForecast.weightedForecast, currency)}
          </p>
          <p className="text-[11px] text-on-surface-variant">Sum of open value × probability</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col gap-1">
          <p className="text-xs font-medium text-on-surface-variant">Realized won ({activeForecast.wonDealsCount})</p>
          <p className="font-headline text-[22px] leading-7 font-semibold text-success tabular-nums">
            {formatCurrency(activeForecast.wonValue, currency)}
          </p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-sm flex flex-col gap-1">
          <p className="text-xs font-medium text-on-surface-variant">Lost ({activeForecast.lostDealsCount})</p>
          <p className="font-headline text-[22px] leading-7 font-semibold text-on-surface-variant tabular-nums">
            {formatCurrency(activeForecast.lostValue, currency)}
          </p>
        </article>
      </section>

      {loading ? (
        <div className="grid grid-flow-col auto-cols-[270px] gap-4 overflow-x-auto pb-4">
          {STAGES.map((st) => (
            <div key={st} className="h-[420px] rounded-xl bg-surface-container-low border border-outline-variant/60 animate-pulse" />
          ))}
        </div>
      ) : (
        <section aria-label="Sales pipeline Kanban board" className="overflow-x-auto pb-4">
          <div className="grid grid-flow-col auto-cols-[270px] gap-4 items-start">
            {STAGES.map((stage) => {
              const stageDeals = deals.filter((d) => d.stage === stage);
              const total = stageDeals.reduce((sum, d) => sum + Number(d.value || 0), 0);
              const isDropActive = hoverStage === stage && draggedId !== null;

              return (
                <div
                  key={stage}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setHoverStage(stage);
                  }}
                  onDragLeave={() => {
                    setHoverStage((prev) => (prev === stage ? null : prev));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setHoverStage(null);
                    if (draggedId !== null) {
                      moveDealToStage(draggedId, stage);
                      setDraggedId(null);
                    }
                  }}
                  className={`bg-surface-container-low border rounded-xl p-3 flex flex-col gap-3 min-h-[420px] transition-colors ${
                    isDropActive ? 'border-primary ring-1 ring-primary/40' : 'border-outline-variant/60'
                  }`}
                >
                  <header className="flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="font-headline text-sm font-semibold text-on-surface whitespace-nowrap">
                        {stage}
                      </h2>
                      <span className="inline-flex items-center justify-center min-w-6 h-5 px-1.5 rounded-md bg-surface-container-lowest border border-outline-variant/60 font-mono text-xs text-on-surface-variant tabular-nums">
                        {stageDeals.length}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-on-surface-variant tabular-nums whitespace-nowrap">
                      {formatCurrency(total, currency)}
                    </span>
                  </header>

                  <div className="flex flex-col gap-2.5">
                    {stageDeals.length === 0 ? (
                      <div className="py-10 px-2 text-center text-xs text-on-surface-variant border border-dashed border-outline-variant/60 rounded-lg">
                        Drop deal here
                      </div>
                    ) : (
                      stageDeals.map((d) => {
                        const prob =
                          d.stage === 'Won'
                            ? 100
                            : d.stage === 'Lost'
                            ? 0
                            : d.probability ?? STAGE_DEFAULT_PROBABILITY[d.stage] ?? 10;
                        const weighted = d.weightedValue ?? (Number(d.value || 0) * prob) / 100;
                        const isOpen = d.stage !== 'Won' && d.stage !== 'Lost';
                        return (
                          <article
                            key={d.id}
                            draggable
                            onDragStart={() => setDraggedId(d.id)}
                            onDragEnd={() => {
                              setDraggedId(null);
                              setHoverStage(null);
                            }}
                            className={`group bg-surface-container-lowest border border-outline-variant/60 rounded-lg p-3.5 shadow-sm hover:border-primary/60 cursor-grab active:cursor-grabbing transition-all flex flex-col gap-2.5 ${
                              draggedId === d.id ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="text-sm font-semibold text-on-surface truncate">{d.customer}</h3>
                                <p className="text-xs text-on-surface-variant truncate">{d.company}</p>
                              </div>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(d)}
                                  aria-label={`Edit deal for ${d.customer}`}
                                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center w-6 h-6 rounded text-on-surface-variant hover:bg-surface-container-low hover:text-primary transition-opacity"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(d)}
                                  aria-label={`Delete deal for ${d.customer}`}
                                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 inline-flex items-center justify-center w-6 h-6 rounded text-on-surface-variant hover:bg-error-container hover:text-error transition-opacity"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <GripVertical className="w-4 h-4 text-outline shrink-0" aria-hidden="true" />
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/40">
                              <div className="flex flex-col">
                                <span className="font-mono text-xs font-medium text-on-surface tabular-nums">
                                  {formatCurrency(d.value, currency)}
                                </span>
                                {isOpen && (
                                  <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                                    Wtd: {formatCurrency(weighted, currency)}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[11px] font-medium px-1.5 py-0.5 rounded bg-surface-container-low text-on-surface-variant tabular-nums">
                                  {prob}%
                                </span>
                                <StatusBadge status={d.stage} />
                              </div>
                            </div>

                            {/* Accessible stage selector for touch/keyboard users */}
                            <label className="sr-only" htmlFor={`stage-select-${d.id}`}>
                              Move {d.company} to stage
                            </label>
                            <select
                              id={`stage-select-${d.id}`}
                              value={d.stage}
                              onChange={(e) => moveDealToStage(d.id, e.target.value)}
                              className="w-full px-2 py-1 rounded bg-surface-container-low border border-outline-variant/50 text-xs text-on-surface-variant focus:border-primary"
                            >
                              {STAGES.map((st) => (
                                <option key={st} value={st}>
                                  Move to: {st}
                                </option>
                              ))}
                            </select>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <Modal
        open={modalOpen}
        title={form.id ? 'Edit pipeline deal' : 'Add pipeline deal'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveDeal} className="flex flex-col gap-4">
          {formError && (
            <div role="alert" className="p-3 rounded-lg bg-error-container text-on-error-container text-xs">
              {formError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">Customer name</span>
            <input
              type="text"
              required
              value={form.customer}
              onChange={(e) => setForm({ ...form, customer: e.target.value })}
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
          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Deal value</span>
              <input
                type="number"
                required
                min="0"
                step="100"
                value={form.value}
                onChange={(e) => setForm({ ...form, value: e.target.value })}
                placeholder="9500"
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface font-mono text-sm focus:border-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface">Stage</span>
              <select
                value={form.stage}
                onChange={(e) => handleStageChangeInForm(e.target.value)}
                className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface text-sm focus:border-primary"
              >
                {STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface">
              Win probability (%)
              {isClosedStageInForm ? ' — locked for closed stage' : ''}
            </span>
            <input
              type="number"
              required
              min="0"
              max="100"
              step="1"
              disabled={isClosedStageInForm}
              value={form.probability}
              onChange={(e) => setForm({ ...form, probability: e.target.value })}
              className="px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-on-surface font-mono text-sm focus:border-primary disabled:opacity-60"
            />
          </label>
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
              {saving ? 'Saving...' : 'Save deal'}
            </button>
          </footer>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete deal?"
        message={`This will permanently remove the deal for ${deleteTarget?.customer || 'this contact'} (${deleteTarget?.company || ''}).`}
        confirmLabel="Delete deal"
        loading={deleting}
        onConfirm={handleConfirmDeleteDeal}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
