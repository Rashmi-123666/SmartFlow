export const VALID_DEAL_STAGES = new Set([
  'New',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Won',
  'Lost',
]);

export const STAGE_DEFAULT_PROBABILITY = {
  New: 10,
  Contacted: 25,
  Qualified: 50,
  'Proposal Sent': 75,
  Won: 100,
  Lost: 0,
};

export function getDefaultProbabilityForStage(stage) {
  return STAGE_DEFAULT_PROBABILITY[stage] ?? 10;
}

export function parseDealProbability(raw, stage) {
  if (stage === 'Won') return { ok: true, value: 100 };
  if (stage === 'Lost') return { ok: true, value: 0 };
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: getDefaultProbabilityForStage(stage) };
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > 100) {
    return { ok: false, error: 'Deal probability must be an integer between 0 and 100.' };
  }
  return { ok: true, value: num };
}

export function getEffectiveProbability(stage, rawProbability) {
  if (stage === 'Won') return 100;
  if (stage === 'Lost') return 0;
  if (rawProbability === null || rawProbability === undefined || rawProbability === '') {
    return getDefaultProbabilityForStage(stage);
  }
  const num = Number(rawProbability);
  if (!Number.isFinite(num)) return getDefaultProbabilityForStage(stage);
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function computeWeightedValue(value, probability, stage) {
  const amount = Number(value) || 0;
  const effProb = getEffectiveProbability(stage, probability);
  return Number(((amount * effProb) / 100).toFixed(2));
}

/**
 * Computes workspace pipeline forecast from deals.
 * - Open deals (not Won/Lost) contribute to openPipelineValue and weightedForecast:
 *   SUM(deal.value * effectiveProbability / 100)
 * - Won deals are tracked separately as realized wonValue (never double-counted in open forecast).
 * - Lost deals are tracked separately with probability 0.
 */
export function computePipelineForecast(deals) {
  let openDealsCount = 0;
  let openPipelineValue = 0;
  let weightedForecast = 0;
  let wonDealsCount = 0;
  let wonValue = 0;
  let lostDealsCount = 0;
  let lostValue = 0;

  for (const deal of deals) {
    const val = Number(deal.value) || 0;
    if (deal.stage === 'Won') {
      wonDealsCount += 1;
      wonValue += val;
    } else if (deal.stage === 'Lost') {
      lostDealsCount += 1;
      lostValue += val;
    } else {
      const prob = getEffectiveProbability(deal.stage, deal.probability);
      openDealsCount += 1;
      openPipelineValue += val;
      weightedForecast += (val * prob) / 100;
    }
  }

  openPipelineValue = Number(openPipelineValue.toFixed(2));
  weightedForecast = Number(weightedForecast.toFixed(2));
  wonValue = Number(wonValue.toFixed(2));
  lostValue = Number(lostValue.toFixed(2));

  return {
    openDealsCount,
    openPipelineValue,
    weightedForecast,
    wonDealsCount,
    wonValue,
    lostDealsCount,
    lostValue,
    totalExpectedRevenue: Number((wonValue + weightedForecast).toFixed(2)),
  };
}
