import { describe, expect, test } from 'bun:test';
import { computeAllocation, computeProposals, CRYPTO_MAX_TOTAL, HORIZON_RISKY_CAP, METALS_MAX_SHARE } from '../src/core/allocation.js';
import { CORE_IDS, CORE_MARKETS } from '../src/core/markets.js';

const base = {
  riskScore: 6,
  horizon: 'long',
  maxLoss: 30,
  investAmount: 100_000_000,
  markets: CORE_MARKETS,
  enabledIds: [...CORE_IDS],
};

const weight = (res, id) => res.items.find((i) => i.id === id)?.weight ?? 0;

describe('allocation engine invariants', () => {
  test('weights sum to exactly 100.0 and amounts sum to invest amount across matrix', () => {
    const horizons = ['short', 'mid', 'long'];
    const losses = [10, 20, 30, 50, 100];
    const amounts = [0, 10_000_000, 123_456_789, 999_999_999];
    for (let score = 1; score <= 10; score += 1) {
      for (const horizon of horizons) {
        for (const maxLoss of losses) {
          const investAmount = amounts[(score + maxLoss + horizon.length) % amounts.length];
          const res = computeAllocation({ ...base, riskScore: score, horizon, maxLoss, investAmount });
          expect(res.ok).toBe(true);
          const sumW = res.items.reduce((s, i) => s + i.weight, 0);
          expect(Math.round(sumW * 10) / 10).toBe(100);
          expect(res.totalWeight).toBe(100);
          const sumA = res.items.reduce((s, i) => s + i.amount, 0);
          expect(sumA).toBe(investAmount);
          expect(Number.isInteger(res.riskScore)).toBe(true);
          expect(res.riskScore).toBe(score);
        }
      }
    }
  });

  test('short horizon never puts more than 15% in non-fund markets', () => {
    for (let score = 1; score <= 10; score += 1) {
      const res = computeAllocation({ ...base, riskScore: score, horizon: 'short', maxLoss: 100 });
      expect(res.riskyWeight).toBeLessThanOrEqual(HORIZON_RISKY_CAP.short * 100 + 0.1);
      expect(weight(res, 'crypto')).toBe(0);
    }
  });

  test('crypto is capped at 6% and only appears for score >= 6 and non-short horizon', () => {
    for (let score = 1; score <= 10; score += 1) {
      for (const horizon of ['short', 'mid', 'long']) {
        const res = computeAllocation({ ...base, riskScore: score, horizon, maxLoss: 100 });
        const w = weight(res, 'crypto');
        expect(w).toBeLessThanOrEqual(CRYPTO_MAX_TOTAL * 100 + 1e-9);
        expect(CRYPTO_MAX_TOTAL).toBe(0.06);
        if (score < 6 || horizon === 'short') expect(w).toBe(0);
      }
    }
  });

  test('declared max loss caps the estimated stress drawdown', () => {
    for (let score = 1; score <= 10; score += 1) {
      for (const maxLoss of [10, 15, 20, 25, 30]) {
        const res = computeAllocation({ ...base, riskScore: score, maxLoss, horizon: 'long' });
        // May slightly overshoot only when crypto is present, which is surfaced as a warning.
        if (res.estDrawdown > maxLoss) expect(res.warnings.length).toBeGreaterThan(0);
        expect(res.estDrawdown).toBeLessThanOrEqual(maxLoss + 5);
      }
    }
  });

  test('disabling a market removes it and redistributes among enabled ones', () => {
    const all = computeAllocation(base);
    expect(weight(all, 'crypto')).toBeGreaterThan(0);
    const res = computeAllocation({ ...base, enabledIds: CORE_IDS.filter((id) => id !== 'crypto') });
    expect(weight(res, 'crypto')).toBe(0);
    expect(res.items.find((i) => i.id === 'crypto').enabled).toBe(false);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(res.riskyWeight).toBeLessThan(all.riskyWeight + 0.1);
  });

  test('disabling funds warns and yields a fully risky portfolio', () => {
    const res = computeAllocation({ ...base, enabledIds: ['iran_stocks', 'us_stocks', 'crypto'] });
    expect(res.safeWeight).toBe(0);
    expect(res.warnings.some((w) => w.includes('صندوق'))).toBe(true);
    expect(res.riskyWeight).toBe(100);
  });

  test('single enabled market receives 100%', () => {
    const res = computeAllocation({ ...base, enabledIds: ['iran_stocks'] });
    expect(weight(res, 'iran_stocks')).toBe(100);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBe(100);
  });

  test('no enabled market returns a clean error', () => {
    const res = computeAllocation({ ...base, enabledIds: [] });
    expect(res.ok).toBe(false);
    expect(res.items.every((i) => i.weight === 0)).toBe(true);
  });

  test('custom markets respect risk fit, max weight, and the 50% total cap', () => {
    const markets = [
      ...CORE_MARKETS,
      { id: 'custom_gold', name: 'طلا', kind: 'custom', riskLevel: 6, maxWeight: 20, description: '' },
    ];
    const res = computeAllocation({ ...base, riskScore: 6, markets, enabledIds: [...CORE_IDS, 'custom_gold'] });
    expect(weight(res, 'custom_gold')).toBe(20);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);

    const far = computeAllocation({ ...base, riskScore: 1, markets, enabledIds: ['iran_stocks', 'funds', 'custom_gold'] });
    expect(weight(far, 'custom_gold')).toBeLessThan(4);

    const big = [
      ...CORE_MARKETS,
      { id: 'custom_a', name: 'A', kind: 'custom', riskLevel: 6, maxWeight: 40, description: '' },
      { id: 'custom_b', name: 'B', kind: 'custom', riskLevel: 6, maxWeight: 40, description: '' },
    ];
    const capped = computeAllocation({ ...base, riskScore: 6, markets: big, enabledIds: [...CORE_IDS, 'custom_a', 'custom_b'] });
    expect(weight(capped, 'custom_a') + weight(capped, 'custom_b')).toBeLessThanOrEqual(50.05);
    expect(capped.warnings.some((w) => w.includes('سفارشی'))).toBe(true);
  });

  test('funds sub-allocation sums to the funds weight (Iran 80 / US 20)', () => {
    const res = computeAllocation(base);
    const funds = res.items.find((i) => i.id === 'funds');
    expect(funds.details.length).toBe(16);
    const iranKeys = [
      'funds_iran_fixed', 'funds_iran_guaranteed', 'funds_iran_index', 'funds_iran_stock', 'funds_iran_mixed',
      'funds_iran_sector', 'funds_iran_leveraged', 'funds_iran_vc', 'funds_iran_private', 'funds_iran_fof',
      'funds_iran_project', 'funds_iran_realestate', 'funds_iran_gold', 'funds_iran_silver', 'funds_iran_commodity',
    ];
    for (const k of iranKeys) {
      expect(funds.details.find((d) => d.key === k).weight).toBeGreaterThan(0);
    }
    const iran = funds.details.filter((d) => iranKeys.includes(d.key)).reduce((s, d) => s + d.weight, 0);
    const us = funds.details.find((d) => d.key === 'funds_us').weight;
    expect(iran + us).toBeCloseTo(funds.weight, 5);
    expect(funds.details.reduce((s, d) => s + d.amount, 0)).toBe(funds.amount);
    expect(iran / funds.weight).toBeCloseTo(0.8, 1);
    expect(us / funds.weight).toBeCloseTo(0.2, 1);
  });

  test('metals is a separate market with its own sub-sections', () => {
    const res = computeAllocation(base);
    const metals = res.items.find((i) => i.id === 'metals');
    expect(metals.enabled).toBe(true);
    expect(metals.weight).toBeGreaterThan(0);
    expect(metals.weight).toBeLessThanOrEqual(14.1);
    expect(metals.details.map((d) => d.key)).toEqual(['metals_gold', 'metals_gold_fund', 'metals_silver']);
    expect(metals.details.reduce((s, d) => s + d.weight, 0)).toBeCloseTo(metals.weight, 5);
    expect(metals.details.reduce((s, d) => s + d.amount, 0)).toBe(metals.amount);
    // Without metals the safe sleeve goes entirely to funds (old behaviour kept).
    const noMetals = computeAllocation({ ...base, enabledIds: CORE_IDS.filter((id) => id !== 'metals') });
    expect(weight(noMetals, 'metals')).toBe(0);
    expect(noMetals.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(noMetals.safeWeight).toBe(noMetals.items.find((i) => i.id === 'funds').weight);
  });

  test('disabling one sub-section redistributes inside the same market', () => {
    const res = computeAllocation({ ...base, disabledSubIds: ['funds_iran_fixed'] });
    const funds = res.items.find((i) => i.id === 'funds');
    const fixed = funds.details.find((d) => d.key === 'funds_iran_fixed');
    const others = funds.details.filter((d) => d.key !== 'funds_iran_fixed').reduce((s, d) => s + d.weight, 0);
    expect(fixed.enabled).toBe(false);
    expect(fixed.weight).toBe(0);
    expect(fixed.amount).toBe(0);
    expect(others).toBeCloseTo(funds.weight, 5);
    expect(funds.details.reduce((s, d) => s + d.amount, 0)).toBe(funds.amount);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(res.totalWeight).toBe(100);
    expect(res.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
  });

  test('disabling all sub-sections of a market redistributes its share to other markets', () => {
    const res = computeAllocation({ ...base, disabledSubIds: ['metals_gold', 'metals_gold_fund', 'metals_silver'] });
    expect(weight(res, 'metals')).toBe(0);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBe(100);
    expect(res.items.find((i) => i.id === 'metals').details.every((d) => d.weight === 0)).toBe(true);
    expect(res.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
  });

  test('manual percentage overrides are applied and the rest is scaled to 100', () => {
    const res = computeAllocation({ ...base, riskScore: 6, overrides: { iran_stocks: 40 } });
    expect(weight(res, 'iran_stocks')).toBe(40);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(res.totalWeight).toBe(100);
    expect(res.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
    expect(weight(res, 'us_stocks')).toBeGreaterThan(0);
    expect(res.params.overridesApplied.iran_stocks).toBe(40);

    const two = computeAllocation({ ...base, riskScore: 6, overrides: { iran_stocks: 30, funds: 60 } });
    expect(weight(two, 'iran_stocks')).toBe(30);
    expect(weight(two, 'funds')).toBeCloseTo(60, 0);
    expect(two.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(two.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);

    const all = computeAllocation({ ...base, riskScore: 6, overrides: { iran_stocks: 70, funds: 30 } });
    expect(weight(all, 'iran_stocks')).toBe(70);
    expect(weight(all, 'funds')).toBe(30);
    expect(all.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);

    const over = computeAllocation({ ...base, riskScore: 6, overrides: { iran_stocks: 80, funds: 60 } });
    expect(over.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(over.warnings.some((w) => w.includes('درصدهای دستی'))).toBe(true);
  });

  test('Iran cycle overlays tilt the portfolio: inflation raises metals, recession lowers risky share', () => {
    const neutral = computeAllocation({ ...base, riskScore: 6 });
    const inflation = computeAllocation({ ...base, riskScore: 6, cycle: { iranRegime: 'inflation', pringStage: 4 } });
    const recession = computeAllocation({ ...base, riskScore: 6, cycle: { iranRegime: 'recession', pringStage: 1 } });
    expect(weight(inflation, 'metals')).toBeGreaterThan(weight(neutral, 'metals'));
    expect(weight(inflation, 'metals')).toBeLessThanOrEqual(METALS_MAX_SHARE * 100 + 0.05);
    expect(recession.riskyWeight).toBeLessThan(neutral.riskyWeight);
    expect(inflation.params.cycle.iranRegime).toBe('inflation');
    expect(inflation.params.cycle.pringStage).toBe(4);
    expect(inflation.notes.join(' ')).toContain('مارتین پرینگ');
    for (const res of [neutral, inflation, recession]) {
      expect(res.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
      expect(res.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
      expect(res.estDrawdown).toBeLessThanOrEqual(base.maxLoss + 5);
    }
  });

  test('Iran-only mode removes US stocks, crypto and international funds', () => {
    const res = computeAllocation({ ...base, riskScore: 8, maxLoss: 50, iranOnly: true });
    expect(weight(res, 'us_stocks')).toBe(0);
    expect(weight(res, 'crypto')).toBe(0);
    expect(res.riskyWeight).toBeLessThanOrEqual(weight(res, 'iran_stocks') + 0.05);
    const funds = res.items.find((i) => i.id === 'funds');
    expect(funds.details.find((d) => d.key === 'funds_us').weight).toBe(0);
    expect(funds.details.find((d) => d.key === 'funds_us').enabled).toBe(false);
    expect(funds.details.filter((d) => d.key.startsWith('funds_iran_')).reduce((s, d) => s + d.weight, 0)).toBeCloseTo(funds.weight, 5);
    expect(res.params.iranOnly).toBe(true);
    expect(res.params.exchangeTradedOnly).toBe(true);
    const metals = res.items.find((i) => i.id === 'metals');
    expect(metals.details.find((d) => d.key === 'metals_gold').weight).toBe(0);
    expect(metals.details.find((d) => d.key === 'metals_gold_fund').weight).toBeGreaterThan(0);
    expect(metals.details.find((d) => d.key === 'metals_silver').weight).toBeGreaterThan(0);
    expect(metals.details.reduce((s, d) => s + d.weight, 0)).toBeCloseTo(metals.weight, 5);
    expect(res.diversification.exchangeTradedOnly).toBe(true);
    expect(res.diversification.iranEquityMinHoldings).toBe(10);
    expect(res.diversification.maxSingleStockPctOfIranEquity).toBe(15);
    expect(res.diversification.maxSectorPctOfIranEquity).toBe(30);
    expect(res.diversification.notes.join(' ')).toContain('بورس');
    // Only exchange-traded sub-sections may carry weight: all Iran fund types + gold/silver funds.
    const metalsKeys = new Set(['metals_gold_fund', 'metals_silver']);
    for (const it of res.items) {
      for (const d of it.details || []) {
        if (d.weight > 0) expect(d.key.startsWith('funds_iran_') || metalsKeys.has(d.key)).toBe(true);
      }
    }
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    expect(res.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
  });

  test('three proposals are returned and ordered by risk', () => {
    const proposals = computeProposals({ ...base, riskScore: 7, maxLoss: 40, cycle: { iranRegime: 'inflation', pringStage: 4 } });
    expect(proposals.map((p) => p.id)).toEqual(['conservative', 'balanced', 'cycle']);
    const [c, b, g] = proposals.map((p) => p.allocation);
    expect(c.riskyWeight).toBeLessThanOrEqual(b.riskyWeight);
    expect(b.riskyWeight).toBeLessThanOrEqual(g.riskyWeight);
    expect(weight(c, 'crypto')).toBe(0);
    for (const p of proposals) {
      expect(p.allocation.ok).toBe(true);
      expect(p.allocation.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
      expect(p.allocation.estDrawdown).toBeLessThanOrEqual(base.maxLoss + 5);
      expect(p.allocation.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
    }
    const iranProposals = computeProposals({ ...base, riskScore: 7, maxLoss: 40, iranOnly: true });
    for (const p of iranProposals) {
      expect(weight(p.allocation, 'us_stocks')).toBe(0);
      expect(weight(p.allocation, 'crypto')).toBe(0);
      expect(p.allocation.items.reduce((s, i) => s + i.weight, 0)).toBeCloseTo(100, 5);
    }
  });

  test('overrides combined with disabled sub-sections still sum to 100', () => {
    const res = computeAllocation({
      ...base,
      riskScore: 7,
      disabledSubIds: ['funds_us', 'metals_silver'],
      overrides: { funds: 25, crypto: 5 },
    });
    expect(weight(res, 'funds')).toBe(25);
    expect(weight(res, 'crypto')).toBe(5);
    expect(res.items.reduce((s, i) => s + i.weight, 0)).toBe(100);
    expect(res.items.reduce((s, i) => s + i.amount, 0)).toBe(base.investAmount);
    const funds = res.items.find((i) => i.id === 'funds');
    expect(funds.details.find((d) => d.key === 'funds_us').weight).toBe(0);
    expect(funds.details.filter((d) => d.key.startsWith('funds_iran_')).reduce((s, d) => s + d.weight, 0)).toBeCloseTo(25, 5);
  });
});
