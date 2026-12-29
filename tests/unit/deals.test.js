import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultProbabilityForStage,
  parseDealProbability,
  getEffectiveProbability,
  computeWeightedValue,
  computePipelineForecast,
} from '../../server/utils/deals.js';

describe('deal probability & weighted forecast unit tests', () => {
  it('returns expected stage default probabilities', () => {
    assert.equal(getDefaultProbabilityForStage('New'), 10);
    assert.equal(getDefaultProbabilityForStage('Contacted'), 25);
    assert.equal(getDefaultProbabilityForStage('Qualified'), 50);
    assert.equal(getDefaultProbabilityForStage('Proposal Sent'), 75);
    assert.equal(getDefaultProbabilityForStage('Won'), 100);
    assert.equal(getDefaultProbabilityForStage('Lost'), 0);
  });

  it('forces Won to 100 and Lost to 0, validates open deal probabilities', () => {
    assert.deepEqual(parseDealProbability(40, 'Won'), { ok: true, value: 100 });
    assert.deepEqual(parseDealProbability(80, 'Lost'), { ok: true, value: 0 });
    assert.deepEqual(parseDealProbability(undefined, 'Qualified'), { ok: true, value: 50 });
    assert.deepEqual(parseDealProbability(65, 'Proposal Sent'), { ok: true, value: 65 });

    assert.equal(parseDealProbability(-1, 'New').ok, false);
    assert.equal(parseDealProbability(101, 'New').ok, false);
    assert.equal(parseDealProbability(33.5, 'New').ok, false);
    assert.equal(parseDealProbability('abc', 'New').ok, false);
  });

  it('computes weighted deal values and pipeline forecasts without double-counting Won', () => {
    assert.equal(computeWeightedValue(10000, 75, 'Proposal Sent'), 7500);
    assert.equal(computeWeightedValue(10000, 10, 'Won'), 10000);
    assert.equal(computeWeightedValue(10000, 90, 'Lost'), 0);
    assert.equal(getEffectiveProbability('Qualified', null), 50);

    const forecast = computePipelineForecast([
      { stage: 'New', value: 1000, probability: 10 }, // weighted 100
      { stage: 'Qualified', value: 4000, probability: 50 }, // weighted 2000
      { stage: 'Proposal Sent', value: 2000, probability: 80 }, // weighted 1600
      { stage: 'Won', value: 5000, probability: 100 }, // realized only
      { stage: 'Lost', value: 3000, probability: 0 }, // lost only
    ]);

    assert.deepEqual(forecast, {
      openDealsCount: 3,
      openPipelineValue: 7000,
      weightedForecast: 3700,
      wonDealsCount: 1,
      wonValue: 5000,
      lostDealsCount: 1,
      lostValue: 3000,
      totalExpectedRevenue: 8700,
    });
  });
});
