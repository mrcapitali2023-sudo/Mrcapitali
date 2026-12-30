// Resolves the current portfolio state of a submission (saved admin adjustments or defaults)
// and computes the allocation plus a context hash used to detect stale AI analysis.

import { createHash } from 'node:crypto';
import { computeAllocation } from './core/allocation.js';
import { ALL_SUB_IDS } from './core/markets.js';

export function hashPortfolioContext({ assessment, investAmount, enabledIds, markets, allocation, disabledSubIds, overrides }) {
  const payload = JSON.stringify({
    v: assessment.testVersion,
    riskScore: assessment.riskScore,
    horizon: assessment.inputs.horizon,
    maxLoss: assessment.inputs.maxLoss,
    investAmount,
    enabledIds: [...enabledIds].sort(),
    disabledSubIds: [...(disabledSubIds || [])].sort(),
    overrides: Object.entries(overrides || {}).sort(([a], [b]) => a.localeCompare(b)),
    markets: markets.map((m) => [m.id, m.name, m.riskLevel, m.maxWeight]),
    weights: allocation.items.map((i) => [i.id, i.weight, (i.details || []).map((d) => [d.key, d.weight])]),
  });
  return createHash('sha256').update(payload).digest('hex');
}

export function resolvePortfolio(submission, markets) {
  const assessment = submission.assessment;
  const saved = submission.portfolioState || null;
  const validIds = new Set(markets.map((m) => m.id));

  let enabledIds;
  let fromSaved = false;
  if (saved && Array.isArray(saved.enabledMarketIds)) {
    enabledIds = [...new Set(saved.enabledMarketIds.map(String))].filter((id) => validIds.has(id));
    fromSaved = true;
  } else {
    enabledIds = markets.filter((m) => m.enabledDefault !== false).map((m) => m.id);
  }

  const savedAmount = saved ? Number(saved.investAmount) : NaN;
  const investAmount = Number.isFinite(savedAmount) && savedAmount > 0 ? Math.round(savedAmount) : submission.investAmount;

  const disabledSubIds = saved && Array.isArray(saved.disabledSubIds)
    ? [...new Set(saved.disabledSubIds.map(String))].filter((id) => ALL_SUB_IDS.includes(id))
    : [];

  const overrides = {};
  if (saved && saved.overrides && typeof saved.overrides === 'object') {
    for (const [id, value] of Object.entries(saved.overrides)) {
      const n = Number(value);
      if (validIds.has(id) && Number.isFinite(n) && n >= 0 && n <= 100) overrides[id] = Math.round(n * 10) / 10;
    }
  }

  const allocation = computeAllocation({
    riskScore: assessment.riskScore,
    horizon: assessment.inputs.horizon,
    maxLoss: assessment.inputs.maxLoss,
    investAmount,
    markets,
    enabledIds,
    disabledSubIds,
    overrides,
  });

  if (allocation.ok && enabledIds.length > 0) {
    // Keep exactly the markets that received weight (or were enabled) for persistence.
    enabledIds = allocation.items.filter((i) => i.enabled).map((i) => i.id);
  }

  const contextHash = hashPortfolioContext({
    assessment, investAmount, enabledIds, markets, allocation, disabledSubIds, overrides,
  });
  return { allocation, enabledIds, investAmount, fromSaved, contextHash, disabledSubIds, overrides };
}
