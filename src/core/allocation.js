// Deterministic portfolio allocation engine (pure, shared between server, admin UI and tests).
// Output weights always sum to exactly 100.0% and amounts sum to the investment amount.
//
// Rules (documented in README / methodology):
// 1. Risky share (stocks + crypto) = min(base by risk score, horizon cap, loss-tolerance cap).
// 2. Crypto is allowed only for risk score >= 5 and non-short horizon, capped at 10% of the portfolio.
// 3. US/Iran equity split shifts slightly toward the US market as risk score rises.
// 4. Funds = safe sleeve (Iran funds 80%, US funds 20% by default), with fixed-income/equity mix by risk.
// 5. Precious metals (gold/coin, gold funds, silver) get a 6-14% hedge share carved out of the safe sleeve.
// 6. Sub-sections of funds and metals can be disabled individually; their share is redistributed inside
//    the same market (or among all enabled markets when every sub-section of a market is disabled).
// 7. Disabled markets get 0% and their share is redistributed among the enabled markets.
// 8. Manual market-level percentage overrides (advisor) are applied last; remaining markets are scaled
//    proportionally so the total stays exactly 100%.
// 9. Custom markets get maxWeight x fit(risk score, market risk level); total custom <= 50%.

import { CORE_IDS, MARKET_SUBS, ALL_SUB_IDS, normalizeMarkets } from './markets.js';
import { normalizeCycle, PROFILE_MULTIPLIERS } from './cycle.js';

export const IRAN_ONLY_MARKETS = ['iran_stocks', 'funds', 'metals'];
export const METALS_MAX_SHARE = 0.18;

// Conservative, risk-first caps. The portfolio manager keeps the risky sleeve
// smaller and leaves a safety buffer under the investor's declared max loss.
export const HORIZON_RISKY_CAP = { short: 0.1, mid: 0.35, long: 0.65 };
export const CRYPTO_MAX_TOTAL = 0.06;
export const CUSTOM_TOTAL_CAP = 0.5;
export const CRYPTO_MIN_SCORE = 6;
export const METALS_STRESS = 0.15;
// Share of the declared max-loss budget actually used, leaving a ~15% safety cushion.
export const RISK_BUDGET_SAFETY = 0.85;
const METALS_BASE_MIN = 0.08;
const METALS_BASE_SLOPE = 0.006;
const METALS_SAFE_SHARE_CAP = 0.35;
const RISKY_STRESS = 0.5;
const FUNDS_STRESS = 0.05;
const CRYPTO_STRESS = 0.7;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;

function stressFor(id, riskLevel) {
  switch (id) {
    case 'iran_stocks': return 0.5;
    case 'us_stocks': return 0.4;
    case 'funds': return FUNDS_STRESS;
    case 'metals': return METALS_STRESS;
    case 'crypto': return CRYPTO_STRESS;
    default: return clamp((Number(riskLevel) || 5) * 0.05, 0.05, 0.55);
  }
}

export function fundsMix(score, horizon, fixedIncomeTilt = 0) {
  // Risk-first sleeve inside funds: more fixed income, less equity.
  if (horizon === 'short') return { fixedIncome: 90, equity: 10 };
  let fixedIncome;
  if (horizon === 'mid') fixedIncome = 75;
  else if (score <= 3) fixedIncome = 80;
  else if (score <= 6) fixedIncome = 60;
  else fixedIncome = 40;
  fixedIncome = clamp(fixedIncome + fixedIncomeTilt, 20, 95);
  return { fixedIncome, equity: 100 - fixedIncome };
}

// Main Iran fund types (all purchasable on TSE/IFB), with their share inside the defensive and equity groups.
// Defensive group (fixed-income part of the mix) and equity group (equity part) keep the existing risk split.
const IRAN_DEFENSIVE_FUNDS = [
  { key: 'funds_iran_fixed', label: 'صندوق‌های درآمد ثابت (ایران)', share: 88, note: 'حفظ ارزش و نقدشوندگی روزانه؛ ستون بخش تدافعی سبد' },
  { key: 'funds_iran_guaranteed', label: 'صندوق‌های تضمین سرمایه (ایران)', share: 12, note: 'اصل سرمایه تضمین‌شده؛ ریسک پایین و بازده نزدیک به درآمد ثابت' },
];

const IRAN_EQUITY_FUNDS = [
  { key: 'funds_iran_index', label: 'صندوق‌های سهامی شاخصی (ایران)', share: 25, note: 'ردیابی شاخص بورس؛ تنوع بالا با هزینه پایین' },
  { key: 'funds_iran_stock', label: 'صندوق‌های سهامی عادی/فعال (ایران)', share: 25, note: 'مدیریت فعال سهام؛ پتانسیل بازده بیشتر با نوسان بیشتر' },
  { key: 'funds_iran_mixed', label: 'صندوق‌های مختلط (ایران)', share: 12, note: 'ترکیب سهام و درآمد ثابت؛ ریسک میانه' },
  { key: 'funds_iran_sector', label: 'صندوق‌های بخشی (ایران)', share: 8, note: 'تمرکز روی یک صنعت؛ نوسان بیشتر، سهم کوچک برای تنوع' },
  { key: 'funds_iran_leveraged', label: 'صندوق‌های اهرمی (ایران)', share: 4, note: 'بازده و افت چند برابر شاخص؛ فقط سهم کوچک و با آگاهی از ریسک' },
  { key: 'funds_iran_vc', label: 'صندوق‌های جسورانه (ایران)', share: 3, note: 'سرمایه‌گذاری خطرپذیر؛ نقدشوندگی کم و ریسک بالا، سهم کوچک' },
  { key: 'funds_iran_private', label: 'صندوق‌های خصوصی (ایران)', share: 3, note: 'سرمایه‌گذاری خصوصی؛ افق بلندمدت و نقدشوندگی محدود' },
  { key: 'funds_iran_fof', label: 'فراصندوق‌ها (ایران)', share: 5, note: 'ترکیب چند صندوق؛ تنوع خودکار با ریسک میانه' },
  { key: 'funds_iran_project', label: 'صندوق‌های پروژه‌ای (ایران)', share: 4, note: 'تأمین مالی پروژه؛ نقدشوندگی و قطعیت بازده کمتر' },
  { key: 'funds_iran_realestate', label: 'صندوق‌های املاک (ایران)', share: 4, note: 'صندوق املاک و مستغلات؛ وابسته به بازار ملک و نقدشوندگی کمتر' },
  { key: 'funds_iran_gold', label: 'صندوق‌های طلا (ایران)', share: 4, note: 'پوشش تورم و نرخ ارز با طلا؛ همسو با بخش فلزات' },
  { key: 'funds_iran_silver', label: 'صندوق‌های نقره (ایران)', share: 2, note: 'پوشش کالایی با نوسان بیشتر از طلا؛ سهم کوچک' },
  { key: 'funds_iran_commodity', label: 'صندوق‌های کالایی (ایران)', share: 1, note: 'سبد کالایی متنوع؛ پوشش تورم با سهم کوچک' },
];

// Shares inside the Iran funds sleeve (sum = 1) for every main fund type.
export const IRAN_FUND_TYPES = [
  ...IRAN_DEFENSIVE_FUNDS.map((f) => ({ key: f.key, label: f.label, group: 'fixed', groupShare: f.share / 100, note: f.note })),
  ...IRAN_EQUITY_FUNDS.map((f) => ({ key: f.key, label: f.label, group: 'equity', groupShare: f.share / 100, note: f.note })),
];

export function metalsMix(goldShare = 50) {
  const gold = clamp(goldShare, 40, 65);
  const goldFund = 30;
  return { gold, goldFund, silver: 100 - gold - goldFund };
}

// Sub-section shares inside a market (sum = 1) and their explanatory notes.
function leafSharesFor(id, score, horizon, ctx = {}) {
  const { fixedIncomeTilt = 0, goldShare = 50, iranOnly = false } = ctx;
  if (id === 'funds') {
    const mix = fundsMix(score, horizon, fixedIncomeTilt);
    const iranShare = iranOnly ? 1 : 0.8;
    // Every main Iran fund type gets a slice of the Iran sleeve: defensive types take the fixed-income part,
    // equity/mixed/commodity types take the equity part. The risk mix stays unchanged.
    const list = IRAN_FUND_TYPES.map((f) => ({
      key: f.key,
      label: f.label,
      share: iranShare * (f.group === 'fixed' ? mix.fixedIncome / 100 : mix.equity / 100) * f.groupShare,
      note: `${f.note} — سهم این نوع از صندوق‌های ایران: ${(f.groupShare * 100).toFixed(0)}٪ (${f.group === 'fixed' ? `از بخش درآمد ثابت ${mix.fixedIncome}٪` : `از بخش سهامی ${mix.equity}٪`})`,
    }));
    if (!iranOnly) {
      list.push({
        key: 'funds_us',
        label: 'صندوق‌های بین‌المللی / آمریکا',
        share: 0.2,
        note: 'صندوق‌های بین‌المللی یا ETF برای تنوع‌بخشی ارزی',
      });
    }
    return list;
  }
  if (id === 'metals') {
    if (iranOnly) {
      // Only exchange-traded instruments: gold fund and silver/commodity fund. No physical coin/gold.
      return [
        {
          key: 'metals_gold_fund',
          label: 'صندوق طلا (قابل خرید در بورس)',
          share: 0.7,
          note: 'صندوق کالایی مبتنی بر طلا، قابل خرید در بورس/فرابورس با نقدشوندگی بالا و نگهداری امن',
        },
        {
          key: 'metals_silver',
          label: 'صندوق نقره / کالایی (قابل خرید در بورس)',
          share: 0.3,
          note: 'صندوق کالایی نقره یا سبد کالایی قابل خرید در بورس؛ نوسان بیشتر از طلا، سهم کوچک برای تنوع',
        },
      ];
    }
    const mix = metalsMix(goldShare);
    return [
      {
        key: 'metals_gold',
        label: 'طلا و سکه',
        share: mix.gold / 100,
        note: 'طلا و سکه فیزیکی؛ پوشش تورم با ریسک نگهداری و نقدشوندگی',
      },
      {
        key: 'metals_gold_fund',
        label: 'صندوق طلا',
        share: mix.goldFund / 100,
        note: 'صندوق‌های کالایی مبتنی بر طلا با نقدشوندگی بالاتر',
      },
      {
        key: 'metals_silver',
        label: 'نقره',
        share: mix.silver / 100,
        note: 'نقره؛ نوسان بیشتر از طلا، سهم کوچک برای تنوع',
      },
    ];
  }
  return [{ key: id, label: null, share: 1, note: null }];
}

function marketNotes(m, weightTenths, score, horizon) {
  const notes = [];
  switch (m.id) {
    case 'iran_stocks':
      notes.push('موتور اصلی رشد سبد؛ نوسان بالا، ورود پله‌ای و تنوع‌بخشی (۱۰ تا ۱۵ سهم یا صندوق سهامی) توصیه می‌شود.');
      break;
    case 'us_stocks':
      notes.push('تنوع‌بخشی بین‌المللی و کاهش ریسک تمرکز؛ به ریسک دسترسی، نرخ ارز و محدودیت‌های قانونی توجه شود.');
      break;
    case 'funds':
      notes.push('لایه کاهنده نوسان سبد؛ ترکیبی از همه انواع اصلی صندوق‌های قابل خرید در بورس ایران: درآمد ثابت و تضمین سرمایه برای حفظ ارزش، سهامی شاخصی و عادی و مختلط برای رشد، و انواع کم‌سهم (بخشی، اهرمی، جسورانه، خصوصی، فراصندوق، پروژه‌ای، املاک، طلا، نقره و کالایی) برای تنوع.');
      break;
    case 'metals':
      if (weightTenths > 0) {
        notes.push('پوشش تورم و کاهش نوسان سبد؛ سهم فلزات گرانبها بین ۸ تا ۱۴ درصد (حداکثر ۱۸ درصد در چرخه تورم) و متناسب با نمره ریسک و سقف تحمل ضرر تعیین شده است.');
      } else {
        notes.push('با توجه به نمره ریسک یا سقف تحمل ضرر اعلام‌شده، سهمی برای فلزات گرانبها تخصیص نیافت.');
      }
      break;
    case 'crypto':
      if (weightTenths > 0) {
        notes.push('پرریسک‌ترین بخش سبد (سقف ۶٪)؛ ورود پله‌ای، نگهداری امن و آمادگی برای افت ۵۰ تا ۷۰ درصدی.');
      } else if (horizon === 'short' || score < CRYPTO_MIN_SCORE) {
        notes.push('با توجه به نمره ریسک یا افق کوتاه‌مدت، سهمی برای رمزارز تخصیص نیافت.');
      }
      break;
    default:
      notes.push(`بازار سفارشی با سطح ریسک ${m.riskLevel} از ۱۰؛ سقف تخصیص ${m.maxWeight}٪ در حالت تناسب کامل.`);
  }
  return notes;
}

function publicMarket(m) {
  return {
    id: m.id,
    name: m.name,
    kind: m.kind,
    riskLevel: m.riskLevel,
    maxWeight: m.maxWeight,
    description: m.description,
  };
}

/**
 * @param {object} params
 * @param {number} params.riskScore 1..10
 * @param {'short'|'mid'|'long'} params.horizon
 * @param {number} params.maxLoss percent 1..100
 * @param {number} params.investAmount integer (Toman)
 * @param {Array} params.markets all market definitions
 * @param {Array<string>} params.enabledIds enabled market ids
 * @param {Array<string>} [params.disabledSubIds] disabled sub-section keys (funds/metals)
 * @param {Record<string, number>} [params.overrides] manual market percentage overrides (0..100)
 * @param {{iranRegime?: string, pringStage?: number|string}} [params.cycle] macro-cycle overlay
 * @param {'conservative'|'balanced'|'growth'} [params.profile] proposal profile
 * @param {boolean} [params.iranOnly] restrict the portfolio to Iran-market instruments
 */
export function computeAllocation({
  riskScore,
  horizon,
  maxLoss,
  investAmount,
  markets,
  enabledIds,
  disabledSubIds,
  overrides,
  cycle,
  profile,
  iranOnly,
}) {
  const score = clamp(Math.round(Number(riskScore) || 1), 1, 10);
  const amount = Math.max(0, Math.round(Number(investAmount) || 0));
  const maxLossPct = clamp(Number(maxLoss) || 10, 1, 100);
  const horizonKey = HORIZON_RISKY_CAP[horizon] ? horizon : 'mid';
  const marketList = normalizeMarkets(markets);
  let enabledSet = new Set((enabledIds || []).map(String).filter((id) => marketList.some((m) => m.id === id)));
  const disabledSubSet = new Set((disabledSubIds || []).map(String).filter((id) => ALL_SUB_IDS.includes(id)));
  const isIranOnly = Boolean(iranOnly);
  const cycleInfo = normalizeCycle(cycle);
  const profileKey = PROFILE_MULTIPLIERS[profile] ? profile : 'balanced';
  const profileDef = PROFILE_MULTIPLIERS[profileKey];
  const cycleFixedTilt = cycleInfo.iran.fixedIncomeTilt + cycleInfo.pring.fixedIncomeTilt;

  const overrideMap = new Map();
  if (overrides && typeof overrides === 'object') {
    for (const [id, value] of Object.entries(overrides)) {
      const n = Number(value);
      if (marketList.some((m) => m.id === id) && Number.isFinite(n)) overrideMap.set(id, clamp(n, 0, 100));
    }
  }

  const warnings = [];
  const notes = [];

  if (isIranOnly) {
    // Keep only instruments available inside Iran (TSE stocks, Iran funds, gold/coin/gold fund/silver).
    const iranSet = new Set([...enabledSet].filter((id) => IRAN_ONLY_MARKETS.includes(id)));
    if (iranSet.size === 0) {
      for (const id of IRAN_ONLY_MARKETS) if (marketList.some((m) => m.id === id)) iranSet.add(id);
      warnings.push('حالت «فقط بازار ایران» فعال است؛ بازارهای ایران (بورس، صندوق‌ها و فلزات) به‌صورت خودکار فعال شدند.');
    }
    enabledSet = iranSet;
    disabledSubSet.add('funds_us');
    disabledSubSet.add('metals_gold');
  }

  const emptyItem = (m) => ({
    ...publicMarket(m),
    enabled: false,
    weight: 0,
    amount: 0,
    details: [],
    notes: [],
    stressDrawdown: null,
  });

  if (enabledSet.size === 0) {
    return {
      ok: false,
      error: 'حداقل یک بازار باید برای تخصیص فعال باشد.',
      riskScore: score,
      investAmount: amount,
      horizon: horizonKey,
      items: marketList.map(emptyItem),
      totalWeight: 0,
      riskyWeight: 0,
      safeWeight: 0,
      estDrawdown: 0,
      portfolioRiskScore: 0,
      warnings: ['هیچ بازاری فعال نیست؛ تخصیصی محاسبه نشد.'],
      notes: [],
      params: null,
    };
  }

  // ----- Target risky share (conservative, risk-budget first) -----
  const riskyBase = 0.05 + ((score - 1) / 9) * 0.55;
  const horizonCap = HORIZON_RISKY_CAP[horizonKey];
  const lossTol = maxLossPct / 100;
  // Risky sleeve is scaled so that the blended stress drawdown stays inside the risk budget:
  // risky * RISKY_STRESS + safe * FUNDS_STRESS <= lossTol * RISK_BUDGET_SAFETY
  const riskBudget = lossTol * RISK_BUDGET_SAFETY;
  const lossCap = clamp((riskBudget - FUNDS_STRESS) / (RISKY_STRESS - FUNDS_STRESS), 0.03, 0.75);
  const riskyTarget = riskyBase * profileDef.riskyMul * cycleInfo.iran.riskyMul;
  const riskyShare = Math.min(riskyTarget, horizonCap, lossCap);

  const cryptoAllowed = profileDef.crypto && !isIranOnly && score >= CRYPTO_MIN_SCORE && horizonKey !== 'short';
  const cryptoRaw = cryptoAllowed
    ? Math.min(riskyShare * clamp((score - 5) * 0.02, 0.02, 0.08), CRYPTO_MAX_TOTAL)
    : 0;
  const stocksShare = Math.max(0, riskyShare - cryptoRaw);
  const usBaseShare = score <= 3 ? 0.25 : score <= 6 ? 0.3 : score <= 8 ? 0.35 : 0.4;
  // Pring's six-stage tilt: bonds (defensive funds) vs US stocks vs commodities (metals).
  const usWeighted = usBaseShare * cycleInfo.pring.usStockMul;
  const iranWeighted = (1 - usBaseShare) * cycleInfo.iran.iranStockMul;
  const usShare = clamp(usWeighted / (usWeighted + iranWeighted), 0.1, 0.55);

  const safeShare = Math.max(0, 1 - riskyShare);
  // Precious metals: 8-14% base, tilted by the cycle (up to 18%), capped by the safe sleeve and loss room.
  let metalsShare = 0;
  if (enabledSet.has('metals')) {
    const base = clamp(METALS_BASE_MIN + score * METALS_BASE_SLOPE, METALS_BASE_MIN, 0.14)
      * cycleInfo.iran.metalsMul * cycleInfo.pring.metalsMul;
    const lossRoom = Math.max(0, (riskBudget - riskyShare * RISKY_STRESS - safeShare * FUNDS_STRESS) / (METALS_STRESS - FUNDS_STRESS));
    metalsShare = Math.min(base, METALS_MAX_SHARE, safeShare * METALS_SAFE_SHARE_CAP, lossRoom);
  }
  const fundsShare = Math.max(0, safeShare - metalsShare);

  const rawCore = {
    iran_stocks: stocksShare * (1 - usShare),
    us_stocks: stocksShare * usShare,
    funds: fundsShare,
    metals: metalsShare,
    crypto: cryptoRaw,
  };

  // ----- Enabled core markets (normalized among enabled core markets) -----
  const enabledCore = CORE_IDS.filter((id) => enabledSet.has(id));
  const coreWeights = {};

  if (enabledCore.length > 0) {
    const rawSum = enabledCore.reduce((s, id) => s + rawCore[id], 0);
    if (rawSum > 1e-12) {
      for (const id of enabledCore) coreWeights[id] = rawCore[id] / rawSum;
    } else {
      // e.g. crypto/metals enabled at a low risk score: fall back to equal split among enabled core markets.
      for (const id of enabledCore) coreWeights[id] = 1 / enabledCore.length;
      warnings.push('ترکیب بازارهای فعال با سطح ریسک سازگار نبود؛ تخصیص مساوی بین بازارهای فعال اعمال شد.');
    }

    // Cap crypto at 10% of the total portfolio (excess goes to other enabled non-crypto markets).
    if ((coreWeights.crypto || 0) > CRYPTO_MAX_TOTAL + 1e-9) {
      const excess = coreWeights.crypto - CRYPTO_MAX_TOTAL;
      coreWeights.crypto = CRYPTO_MAX_TOTAL;
      const others = enabledCore.filter((id) => id !== 'crypto');
      if (others.length === 0) {
        coreWeights.crypto = 1;
      } else {
        const otherRaw = others.reduce((s, id) => s + rawCore[id], 0);
        if (otherRaw > 1e-12) {
          for (const id of others) coreWeights[id] += excess * (rawCore[id] / otherRaw);
        } else {
          for (const id of others) coreWeights[id] += excess / others.length;
        }
      }
    }
  }

  // ----- Custom markets -----
  const customWeights = {};
  let customTotal = 0;
  const enabledCustom = marketList.filter((m) => m.kind === 'custom' && enabledSet.has(m.id));
  for (const m of enabledCustom) {
    const fit = clamp(1 - Math.abs(score - m.riskLevel) / 6, 0, 1);
    if (fit <= 0) {
      notes.push(`بازار «${m.name}» به دلیل فاصله زیاد سطح ریسک آن با نمره ریسک سرمایه‌گذار، سهمی دریافت نکرد.`);
      continue;
    }
    const maxW = clamp(Number(m.maxWeight) || 10, 1, 50) / 100;
    const w = maxW * fit;
    customWeights[m.id] = w;
    customTotal += w;
  }
  if (customTotal > CUSTOM_TOTAL_CAP) {
    const scale = CUSTOM_TOTAL_CAP / customTotal;
    for (const id of Object.keys(customWeights)) customWeights[id] *= scale;
    customTotal = CUSTOM_TOTAL_CAP;
    warnings.push('مجموع سقف بازارهای سفارشی به ۵۰٪ کل سبد محدود شد.');
  }

  // ----- Merge core + custom -----
  let weights = {};
  if (enabledCore.length > 0) {
    const coreScale = 1 - customTotal;
    for (const id of enabledCore) weights[id] = (coreWeights[id] || 0) * coreScale;
    for (const id of Object.keys(customWeights)) weights[id] = customWeights[id];
  } else if (customTotal > 1e-12) {
    for (const id of Object.keys(customWeights)) weights[id] = customWeights[id] / customTotal;
  }

  let weightSum = Object.values(weights).reduce((s, v) => s + v, 0);
  if (weightSum <= 1e-12) {
    const enabledList = [...enabledSet];
    weights = {};
    for (const id of enabledList) weights[id] = 1 / enabledList.length;
    weightSum = 1;
    warnings.push('ترکیب بازارهای فعال با سطح ریسک سازگار نبود؛ تخصیص مساوی بین بازارهای فعال اعمال شد.');
  }

  // ----- Manual market overrides (advisor) -----
  const appliedOverrides = {};
  if (overrideMap.size > 0) {
    const activeBaseIds = marketList
      .filter((m) => enabledSet.has(m.id) && (weights[m.id] || 0) > 0)
      .map((m) => m.id);
    const ovIds = activeBaseIds.filter((id) => overrideMap.has(id));
    if (ovIds.length > 0) {
      const ovSum = ovIds.reduce((s, id) => s + overrideMap.get(id) / 100, 0);
      const freeIds = activeBaseIds.filter((id) => !overrideMap.has(id));
      const freeBaseSum = freeIds.reduce((s, id) => s + (weights[id] || 0), 0);
      if (freeIds.length === 0) {
        if (ovSum > 1e-12) {
          for (const id of ovIds) {
            weights[id] = overrideMap.get(id) / 100 / ovSum;
            appliedOverrides[id] = round1(weights[id] * 100);
          }
        } else {
          warnings.push('درصدهای دستی نامعتبر بود؛ تخصیص خودکار اعمال شد.');
        }
      } else if (ovSum >= 1 - 1e-9) {
        for (const id of ovIds) {
          weights[id] = overrideMap.get(id) / 100 / ovSum;
          appliedOverrides[id] = round1(weights[id] * 100);
        }
        for (const id of freeIds) weights[id] = 0;
        warnings.push('مجموع درصدهای دستی به ۱۰۰٪ یا بیشتر رسید؛ درصدها به نسبت ۱۰۰٪ تنظیم شد و بازارهای بدون درصد دستی صفر شدند.');
      } else {
        const remainder = 1 - ovSum;
        for (const id of ovIds) {
          weights[id] = overrideMap.get(id) / 100;
          appliedOverrides[id] = round1(weights[id] * 100);
        }
        for (const id of freeIds) {
          weights[id] = freeBaseSum > 1e-12 ? ((weights[id] || 0) / freeBaseSum) * remainder : remainder / freeIds.length;
        }
      }
      notes.push('درصدهای دستی مشاور برای برخی بازارها اعمال شد و درصد بازارهای دیگر به نسبت تنظیم گردید.');
    }
    const ignored = [...overrideMap.keys()].filter((id) => !activeBaseIds.includes(id));
    if (ignored.length) {
      notes.push(`درصد دستی برای بازارهای بدون سهم پایه یا حذف‌شده (${ignored.map((id) => marketList.find((m) => m.id === id)?.name || id).join('، ')}) قابل اعمال نبود.`);
    }
  }

  // ----- Expand markets into leaf allocations (sub-sections) -----
  let leafList = [];
  const buildLeaves = (respectDisabledSubs) => {
    const list = [];
    for (const m of marketList) {
      if (!enabledSet.has(m.id)) continue;
      const w = weights[m.id] || 0;
      if (w <= 0) continue;
      const shares = leafSharesFor(m.id, score, horizonKey, { fixedIncomeTilt: cycleFixedTilt, goldShare: cycleInfo.iran.goldShare, iranOnly: isIranOnly });
      const leaves = respectDisabledSubs ? shares.filter((l) => !disabledSubSet.has(l.key)) : shares;
      const shareSum = leaves.reduce((s, l) => s + l.share, 0);
      if (leaves.length === 0 || shareSum <= 1e-12) {
        if (respectDisabledSubs && shares.length > 1) {
          notes.push(`همه زیربخش‌های «${m.name}» توسط مشاور حذف شده است؛ سهم این بخش بین سایر بخش‌های فعال بازتوزیع شد.`);
        }
        continue;
      }
      for (const l of leaves) {
        list.push({ market: m, key: l.key, label: l.label, note: l.note, rawWeight: w * (l.share / shareSum) });
      }
    }
    return list;
  };

  leafList = buildLeaves(true);
  let leafSum = leafList.reduce((s, l) => s + l.rawWeight, 0);
  if (leafSum <= 1e-12) {
    leafList = buildLeaves(false);
    leafSum = leafList.reduce((s, l) => s + l.rawWeight, 0);
    if (leafSum <= 1e-12) {
      leafList = [];
      const enabledList = marketList.filter((m) => enabledSet.has(m.id));
      const eq = 1 / Math.max(1, enabledList.length);
      for (const m of enabledList) {
        const shares = leafSharesFor(m.id, score, horizonKey, { fixedIncomeTilt: cycleFixedTilt, goldShare: cycleInfo.iran.goldShare, iranOnly: isIranOnly });
        for (const l of shares) {
          leafList.push({ market: m, key: l.key, label: l.label, note: l.note, rawWeight: eq * l.share });
        }
      }
      leafSum = 1;
    }
    warnings.push('ترکیب بازارهای فعال با سطح ریسک سازگار نبود؛ تخصیص مساوی بین بازارهای فعال اعمال شد.');
  }

  // ----- Round leaf weights to tenths of a percent (largest remainder) -----
  const rawTenths = leafList.map((l) => (l.rawWeight / leafSum) * 1000);
  const tenths = rawTenths.map((v) => Math.floor(v + 1e-9));
  const remaining = 1000 - tenths.reduce((s, v) => s + v, 0);
  const fracOrder = rawTenths
    .map((v, i) => ({ i, frac: v - tenths[i] }))
    .sort((a, b) => b.frac - a.frac || leafList[b.i].market.riskLevel - leafList[a.i].market.riskLevel);
  for (let k = 0; k < remaining && fracOrder.length; k += 1) {
    tenths[fracOrder[k % fracOrder.length].i] += 1;
  }

  // ----- Leaf amounts (sum must equal the investment amount) -----
  const amounts = tenths.map((t) => Math.round((amount * t) / 1000));
  const amountDiff = amount - amounts.reduce((s, v) => s + v, 0);
  if (amountDiff !== 0 && amounts.length) {
    let maxIdx = 0;
    for (let i = 1; i < tenths.length; i += 1) if (tenths[i] > tenths[maxIdx]) maxIdx = i;
    amounts[maxIdx] += amountDiff;
  }

  const leavesByMarket = new Map();
  leafList.forEach((l, i) => {
    if (!leavesByMarket.has(l.market.id)) leavesByMarket.set(l.market.id, []);
    leavesByMarket.get(l.market.id).push({ ...l, tenths: tenths[i], amount: amounts[i] });
  });

  // ----- Build market items -----
  const items = marketList.map((m) => {
    const enabled = enabledSet.has(m.id);
    const leaves = leavesByMarket.get(m.id) || [];
    const mTenths = leaves.reduce((s, l) => s + l.tenths, 0);
    if (!enabled) {
      return {
        ...emptyItem(m),
        notes: ['حذف‌شده توسط مشاور؛ سهم آن بین بازارهای تأییدشده بازتوزیع شد.'],
      };
    }
    if (mTenths <= 0) {
      const subs = (MARKET_SUBS[m.id] || []).map((sub) => ({
        key: sub.key,
        label: sub.label,
        enabled: !disabledSubSet.has(sub.key),
        weight: 0,
        amount: 0,
        note: disabledSubSet.has(sub.key) ? 'حذف‌شده توسط مشاور' : '',
      }));
      return {
        ...emptyItem(m),
        enabled: true,
        details: subs,
        notes: marketNotes(m, 0, score, horizonKey),
      };
    }

    const weight = mTenths / 10;
    const mAmount = leaves.reduce((s, l) => s + l.amount, 0);
    const subsDef = MARKET_SUBS[m.id] || [];
    const details = subsDef.map((sub) => {
      const leaf = leaves.find((l) => l.key === sub.key);
      const isDisabled = disabledSubSet.has(sub.key);
      return {
        key: sub.key,
        label: sub.label,
        enabled: !isDisabled,
        weight: leaf ? leaf.tenths / 10 : 0,
        amount: leaf ? leaf.amount : 0,
        note: isDisabled ? 'حذف‌شده توسط مشاور؛ سهم آن داخل همین بخش بازتوزیع شد.' : (leaf?.note || ''),
      };
    });

    const itemNotes = marketNotes(m, mTenths, score, horizonKey);
    const excludedSubs = subsDef.filter((s) => disabledSubSet.has(s.key));
    if (excludedSubs.length) {
      itemNotes.push(`زیربخش‌های حذف‌شده توسط مشاور: ${excludedSubs.map((s) => s.label).join('، ')}. سهم آن‌ها بین زیربخش‌های فعال همین بخش بازتوزیع شد.`);
    }

    return {
      ...publicMarket(m),
      enabled: true,
      weight,
      amount: mAmount,
      details,
      notes: itemNotes,
      stressDrawdown: round1((mTenths / 1000) * stressFor(m.id, m.riskLevel) * 100),
    };
  });

  // ----- Portfolio-level metrics -----
  let estDrawdown = 0;
  let portfolioRiskScore = 0;
  let riskyTenths = 0;
  let safeTenths = 0;
  let totalTenths = 0;
  for (const m of marketList) {
    const leaves = leavesByMarket.get(m.id);
    if (!leaves) continue;
    const mt = leaves.reduce((s, l) => s + l.tenths, 0);
    if (mt <= 0) continue;
    totalTenths += mt;
    const w = mt / 1000;
    estDrawdown += w * stressFor(m.id, m.riskLevel);
    portfolioRiskScore += w * (Number(m.riskLevel) || 5);
    if (m.id === 'funds' || m.id === 'metals') safeTenths += mt;
    else riskyTenths += mt;
  }
  estDrawdown = round1(estDrawdown * 100);
  portfolioRiskScore = round1(portfolioRiskScore);

  // ----- Warnings & notes -----
  if (!enabledSet.has('funds') && !enabledSet.has('metals') && enabledCore.length > 0) {
    warnings.push('بازار صندوق‌ها (لایه کاهنده نوسان) حذف شده است؛ کل سبد در بازارهای ریسکی قرار می‌گیرد و نوسان آن محسوس‌تر می‌شود.');
  }
  if (estDrawdown > maxLossPct + 0.5) {
    warnings.push(`افت برآوردی سبد در سناریوی بحرانی (حدود ${Math.round(estDrawdown)}٪) از سقف تحمل ضرر اعلام‌شده (${maxLossPct}٪) بیشتر است؛ ترکیب بازارها یا مبلغ را بازبینی کنید.`);
  }
  if (enabledSet.has('crypto') && cryptoRaw === 0 && !warnings.some((w) => w.includes('تخصیص مساوی'))) {
    notes.push('رمزارز فعال است اما با توجه به نمره ریسک یا افق کوتاه‌مدت، سهمی برای آن تخصیص نیافت.');
  }
  const cryptoItem = items.find((i) => i.id === 'crypto');
  if (cryptoItem && cryptoItem.weight >= CRYPTO_MAX_TOTAL * 100 - 0.1) {
    notes.push('سقف ۶٪ رمزارز اعمال شد.');
  }
  const exchangeTradedOnly = isIranOnly;
  const diversificationNotes = exchangeTradedOnly
    ? [
      'همه ابزارهای این سبد از بورس یا فرابورس ایران قابل خرید هستند: سهام، همه انواع اصلی صندوق‌های ایران (درآمد ثابت، تضمین سرمایه، سهامی شاخصی و عادی، مختلط، بخشی، اهرمی، جسورانه، خصوصی، فراصندوق، پروژه‌ای، املاک، طلا، نقره و کالایی)، صندوق طلا و صندوق نقره/کالایی.',
      'در بخش سهام ایران حداقل ۱۰ تا ۱۵ سهم از حداقل ۵ صنعت مختلف انتخاب شود؛ سهم هر شرکت حداکثر ۱۵٪ و سهم هر صنعت حداکثر ۳۰٪ از کل بخش سهام ایران باشد.',
      'ورود به سهام و صندوق‌های سهامی پله‌ای باشد و در صورت تمرکز بالای یک صنعت، سبد بازتوازن شود.',
    ]
    : [
      'تنوع‌بخشی بین دارایی‌ها، بازارها و صنایع رعایت شود؛ در بخش سهام ایران حداقل ۱۰ تا ۱۵ سهم از صنایع مختلف انتخاب شود.',
    ];
  for (const dn of diversificationNotes) notes.push(dn);
  if (riskyTenths === 0) {
    notes.push('کل سبد در صندوق‌های سرمایه‌گذاری و فلزات گرانبها (دارایی‌های کم‌نوسان‌تر) قرار گرفته است.');
  }
  if (cycleInfo.iranRegime !== 'neutral' || cycleInfo.pringStage !== 3) {
    notes.push(`چرخه اقتصادی: ${cycleInfo.iran.label} — ${cycleInfo.iran.description}`);
    notes.push(`چرخه آمریکا (مارتین پرینگ): ${cycleInfo.pring.label}؛ دارایی‌های برتر این مرحله: ${cycleInfo.pring.favored}. ${cycleInfo.pring.description}`);
  }
  if (isIranOnly) {
    notes.push('حالت «فقط بازار ایران»: بورس آمریکا، رمزارز و صندوق‌های بین‌المللی حذف شدند؛ پوشش ارزی و تورمی از طریق طلا، سکه و صندوق طلا انجام می‌شود.');
  }
  notes.push(`رویکرد محافظه‌کارانه و ریسک‌محور: سهم دارایی‌های ریسکی با سقف نمره ریسک، افق سرمایه‌گذاری و بودجه ریسک (${Math.round(RISK_BUDGET_SAFETY * 100)}٪ سقف تحمل ضرر اعلام‌شده) محدود شده است. ورود پله‌ای، تنوع‌بخشی و بازتوازن دوره‌ای برای کنترل و پوشش ریسک توصیه می‌شود.`);

  return {
    ok: true,
    riskScore: score,
    investAmount: amount,
    horizon: horizonKey,
    items,
    totalWeight: totalTenths / 10,
    riskyWeight: riskyTenths / 10,
    safeWeight: safeTenths / 10,
    estDrawdown,
    portfolioRiskScore,
    warnings,
    notes,
    diversification: {
      exchangeTradedOnly,
      iranEquityMinHoldings: 10,
      maxSingleStockPctOfIranEquity: 15,
      maxSectorPctOfIranEquity: 30,
      notes: diversificationNotes,
    },
    params: {
      riskyBase: round1(riskyBase * 100),
      horizonCap: round1(horizonCap * 100),
      lossCap: round1(lossCap * 100),
      riskyShare: round1(riskyShare * 100),
      riskBudgetSafety: round1(RISK_BUDGET_SAFETY * 100),
      usShareOfStocks: round1(usShare * 100),
      cryptoAllowed,
      cryptoCap: CRYPTO_MAX_TOTAL * 100,
      metalsShare: round1(metalsShare * 100),
      customTotal: round1(customTotal * 100),
      overridesApplied: appliedOverrides,
      profile: profileKey,
      iranOnly: isIranOnly,
      exchangeTradedOnly,
      cycle: {
        iranRegime: cycleInfo.iranRegime,
        iranLabel: cycleInfo.iran.label,
        iranDescription: cycleInfo.iran.description,
        pringStage: cycleInfo.pringStage,
        pringLabel: cycleInfo.pring.label,
        pringFavored: cycleInfo.pring.favored,
        pringDescription: cycleInfo.pring.description,
      },
      stressAssumptions: { iran_stocks: 50, us_stocks: 40, funds: 5, metals: 15, crypto: 70, custom: '۵٪ × سطح ریسک' },
    },
  };
}

// Three advisor-selectable proposals built on the same risk-first engine:
// conservative (lowest risk), balanced (base recommendation) and cycle (controlled use of cycle opportunities).
export const PROPOSAL_PROFILES = [
  {
    id: 'conservative',
    label: 'محافظه‌کار — حداقل ریسک',
    subtitle: 'سهم دارایی‌های ریسکی ۳۰٪ کمتر، بدون رمزارز؛ مناسب اولویت حفظ سرمایه و کمترین نوسان.',
    profile: 'conservative',
  },
  {
    id: 'balanced',
    label: 'متعادل — پیشنهاد پایه',
    subtitle: 'ترکیب کنترل‌شده ریسک و رشد با بودجه ریسک ۸۵٪ سقف تحمل ضرر؛ پیشنهاد اصلی موتور.',
    profile: 'balanced',
  },
  {
    id: 'cycle',
    label: 'چرخه‌ای — فرصت کنترل‌شده',
    subtitle: 'استفاده کمی بیشتر از فرصت چرخه رونق/تورم، همچنان محدود به سقف افق و سقف تحمل ضرر.',
    profile: 'growth',
  },
];

export function computeProposals(params = {}) {
  const base = { ...params };
  delete base.overrides;
  delete base.profile;
  return PROPOSAL_PROFILES.map((p) => ({
    id: p.id,
    label: p.label,
    subtitle: p.subtitle,
    profile: p.profile,
    allocation: computeAllocation({ ...base, profile: p.profile }),
  }));
}
