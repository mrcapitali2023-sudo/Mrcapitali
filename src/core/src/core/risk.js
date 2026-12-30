// Two-stage risk assessment (pure, shared between server, admin UI and tests).
// Stage 1: risk capacity from financial/personal factors (objective ability to bear loss).
// Stage 2: psychological tolerance from two validated instruments:
//   (a) Grable & Lytton 13-item Financial Risk Tolerance Scale (1999)
//   (b) DOSPERT financial risk-taking subscale, 6 items (Weber, Blais & Betz, 2002)
// Overall score: 1 (lowest risk) to 10 (highest risk). See README / methodology for full rules.

import { ageFromJalali, formatJalaliLong } from './jalaali.js';
import { scoreGl, scoreDospert, scoreArab, TEST_VERSION, GL_VERSION, DOSPERT_VERSION, ARAB_VERSION } from './riskTest.js';
import { formatNumber, formatPercent } from './format.js';

export { TEST_VERSION, GL_VERSION, DOSPERT_VERSION, ARAB_VERSION };

// Weight of each psychological instrument inside stage 2 (sum = 1).
export const PSY_WEIGHTS = { gl: 0.35, dospert: 0.25, arab: 0.4 };
// If the two instruments disagree by more than this (on the 1-10 scale), the lower score dominates.
export const PSY_INCONSISTENT_THRESHOLD = 2.5;

export const JOB_OPTIONS = [
  { key: 'employee', label: 'کارمند' },
  { key: 'homemaker', label: 'خانه‌دار' },
  { key: 'self', label: 'آزاد' },
  { key: 'other', label: 'سایر' },
];

export const GOAL_OPTIONS = [
  { key: 'growth', label: 'رشد اصل سرمایه' },
  { key: 'retirement', label: 'بازنشستگی' },
  { key: 'children', label: 'آینده فرزندان' },
  { key: 'other', label: 'سایر' },
];

export const HORIZON_OPTIONS = [
  { key: 'short', label: 'کوتاه‌مدت (۳ تا ۶ ماه)' },
  { key: 'mid', label: 'میان‌مدت (۶ ماه تا ۱ سال)' },
  { key: 'long', label: 'بلندمدت (بیش از ۲ سال)' },
];

export const LOSS_OPTIONS = [10, 15, 20, 25, 30, 35];

export const RISK_BANDS = [
  { key: 'very_low', min: 1, max: 2, label: 'بسیار محافظه‌کار', description: 'حفظ اصل سرمایه اولویت اصلی است و نوسان باید بسیار کم باشد.' },
  { key: 'low', min: 3, max: 4, label: 'محافظه‌کار', description: 'اولویت با حفظ ارزش و نقدشوندگی است؛ سهم دارایی‌های پرریسک محدود می‌ماند.' },
  { key: 'moderate', min: 5, max: 6, label: 'متعادل', description: 'تعادل میان رشد سرمایه و کنترل نوسان؛ نوسان متوسط قابل قبول است.' },
  { key: 'growth', min: 7, max: 8, label: 'رشدگرا', description: 'هدف اصلی رشد سرمایه در بلندمدت است و نوسان قابل توجه پذیرفته می‌شود.' },
  { key: 'aggressive', min: 9, max: 10, label: 'تهاجمی', description: 'تمرکز بر حداکثر رشد بلندمدت؛ افت‌های سنگین بازار پذیرفته می‌شود.' },
];

// Weights of the stage-1 capacity factors (sum = 1).
export const CAPACITY_WEIGHTS = {
  horizon: 0.22,
  loss: 0.22,
  age: 0.2,
  liquidity: 0.16,
  job: 0.08,
  goal: 0.06,
  home: 0.06,
};

// Hard ceilings on the overall risk score by investment horizon.
export const HORIZON_SCORE_CAPS = { short: 4, mid: 7, long: null };

const HORIZON_SCORE = { short: 2, mid: 5, long: 9 };
const GOAL_SCORE = { growth: 8, retirement: 6, children: 6.5, other: 5.5 };
const JOB_SCORE = { employee: 8, self: 6.5, homemaker: 5.5, other: 5.5 };

const HORIZON_TEXT = {
  short: 'افق ۳ تا ۶ ماهه فرصت کافی برای جبران افت‌های بازار نمی‌دهد؛ سبد باید به سمت دارایی‌های کم‌نوسان و نقدشونده متمایل باشد.',
  mid: 'افق ۶ ماه تا ۱ سال اجازه نوسان متوسط می‌دهد، اما ریسک‌های پرنوسان باید محدود بمانند.',
  long: 'افق بیش از ۲ سال توان جبران افت‌های موقت را افزایش می‌دهد و ظرفیت پذیرش سهام را بالا می‌برد.',
};

const TOLERANCE_TEXT = {
  low: 'در مواجهه با عدم قطعیت محتاط است و ترجیح می‌دهد اصل پول حفظ شود.',
  below_average: 'تمایل محدودی به پذیرش ریسک دارد و به گزینه‌های کم‌ریسک تمایل بیشتری نشان می‌دهد.',
  average: 'تعادل نسبی بین ریسک و بازده را می‌پذیرد و در تصمیم‌ها محتاطانه عمل می‌کند.',
  above_average: 'برای کسب بازده بیشتر، پذیرش نوسان قابل توجه برایش راحت است.',
  high: 'ریسک‌پذیری بالایی دارد و در تصمیم‌های سرمایه‌گذاری به دنبال بازده‌های بزرگ‌تر است.',
};

const BEHAVIOR_TEXT = {
  willingness: 'در تصمیم‌های مالی تمایل دارد ریسک‌های محاسبه‌شده را بپذیرد و بین ریسک و بازده تعادل برقرار کند.',
  comfort: 'با بازارهای ریسکی راحت است و تجربه یا اعتماد بیشتری در مواجهه با نوسان دارد.',
  speculation: 'به موقعیت‌های پرنوسان و با شانس بازده بالا (سفته‌بازی) گرایش بیشتری دارد؛ این بخش نیازمند سقف‌گذاری دقیق است.',
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round1 = (v) => Math.round(v * 10) / 10;

export function bandForScore(score) {
  const s = clamp(Math.round(Number(score) || 1), 1, 10);
  return RISK_BANDS.find((b) => s >= b.min && s <= b.max) || RISK_BANDS[0];
}

/** Descriptive band for the composite psychological tolerance (1-10), using G&L band cut-points. */
export function bandForPsyNormalized(normalized) {
  const n = Number(normalized) || 0;
  if (n <= 2.3) return { key: 'low', label: 'تحمل ریسک پایین' };
  if (n <= 3.4) return { key: 'below_average', label: 'کمی کمتر از متوسط' };
  if (n <= 5.0) return { key: 'average', label: 'متوسط' };
  if (n <= 6.0) return { key: 'above_average', label: 'بیشتر از متوسط' };
  return { key: 'high', label: 'تحمل ریسک بالا' };
}

export function capacityLabel(score) {
  if (score < 3.5) return 'پایین';
  if (score < 5) return 'نسبتاً پایین';
  if (score < 6.5) return 'متوسط';
  if (score < 8) return 'نسبتاً بالا';
  return 'بالا';
}

export function labelOf(options, key, fallback = '—') {
  return options.find((o) => o.key === key)?.label || fallback;
}

/**
 * Computes the full risk assessment.
 * @param {object} input validated personal/financial data + glAnswers
 * @param {{now?: Date}} options
 */
export function computeRiskAssessment(input, options = {}) {
  const now = options.now || new Date();
  const age = ageFromJalali(input.birthYear, input.birthMonth, input.birthDay, now);
  const totalCapital = Math.max(0, Number(input.totalCapital) || 0);
  const investAmount = Math.max(0, Number(input.investAmount) || 0);
  const maxLoss = Number(input.maxLoss) || 10;
  const ratio = totalCapital > 0 ? investAmount / totalCapital : 0;

  const horizonLabel = labelOf(HORIZON_OPTIONS, input.horizon);
  const jobLabel = labelOf(JOB_OPTIONS, input.job);
  const goalLabel = labelOf(GOAL_OPTIONS, input.goal);

  // ----- Stage 1: risk capacity -----
  const ageScore = round1(clamp(10 - (age - 25) * 0.18, 1, 10));
  const horizonScore = HORIZON_SCORE[input.horizon] ?? 5;
  const lossScore = round1(clamp(maxLoss / 4, 1, 10));
  const liquidityScore = round1(clamp(10 - ratio * 7, 3, 10));
  const jobScore = JOB_SCORE[input.job] ?? 5.5;
  const goalScore = GOAL_SCORE[input.goal] ?? 5.5;
  const homeScore = input.isHomeowner ? 7 : 5;

  const factors = [
    { key: 'horizon', label: 'افق سرمایه‌گذاری', weight: CAPACITY_WEIGHTS.horizon, score: horizonScore, value: horizonLabel },
    { key: 'loss', label: 'تحمل ضرر اعلام‌شده', weight: CAPACITY_WEIGHTS.loss, score: lossScore, value: `توقف در ضرر ${formatPercent(maxLoss, 0)}` },
    { key: 'age', label: 'سن', weight: CAPACITY_WEIGHTS.age, score: ageScore, value: `${formatNumber(age)} سال` },
    { key: 'liquidity', label: 'سهم مبلغ سرمایه‌گذاری از کل سرمایه', weight: CAPACITY_WEIGHTS.liquidity, score: liquidityScore, value: formatPercent(clamp(ratio, 0, 1) * 100, 0) },
    { key: 'job', label: 'وضعیت شغلی', weight: CAPACITY_WEIGHTS.job, score: jobScore, value: jobLabel },
    { key: 'goal', label: 'هدف سرمایه‌گذاری', weight: CAPACITY_WEIGHTS.goal, score: goalScore, value: goalLabel },
    { key: 'home', label: 'مالکیت مسکن', weight: CAPACITY_WEIGHTS.home, score: homeScore, value: input.isHomeowner ? 'بله' : 'خیر' },
  ];

  const capacityScore = round1(clamp(
    factors.reduce((sum, f) => sum + f.score * f.weight, 0),
    1,
    10,
  ));

  // ----- Stage 2: psychological risk tolerance (three instruments) -----
  const gl = scoreGl(input.glAnswers);
  const dospert = scoreDospert(input.dospertAnswers);
  const arab = scoreArab(input.arabAnswers);
  const psyScores = [
    { key: 'gl', label: 'گریبل-لیتون', value: gl.normalized, weight: PSY_WEIGHTS.gl },
    { key: 'dospert', label: 'DOSPERT', value: dospert.normalized, weight: PSY_WEIGHTS.dospert },
    { key: 'arab', label: 'ARAB', value: arab.normalized, weight: PSY_WEIGHTS.arab },
  ];
  const psyValues = psyScores.map((s) => s.value);
  const psyDiff = round1(Math.max(...psyValues) - Math.min(...psyValues));
  const psyCoherent = psyDiff <= PSY_INCONSISTENT_THRESHOLD;
  let toleranceRaw;
  let psyRule;
  if (psyCoherent) {
    toleranceRaw = psyScores.reduce((sum, s) => sum + s.value * s.weight, 0);
    psyRule = 'میانگین وزنی سه آزمون روان‌شناختی (گریبل-لیتون ۳۵٪، DOSPERT ۲۵٪، ARAB عمیق ۴۰٪)';
  } else {
    const sorted = [...psyScores].sort((a, b) => a.value - b.value);
    const lowest = sorted[0];
    const others = sorted.slice(1);
    const otherAvg = (others[0].value + others[1].value) / 2;
    toleranceRaw = 0.6 * lowest.value + 0.4 * otherAvg;
    psyRule = 'ناهمخوانی آزمون‌های روان‌شناختی: وزن ۶۰٪ برای کمترین نمره و ۴۰٪ برای میانگین دو آزمون دیگر';
  }
  const stage2 = {
    raw: gl.raw,
    min: gl.min,
    max: gl.max,
    bandKey: gl.bandKey,
    bandLabel: gl.bandLabel,
    normalized: round1(clamp(toleranceRaw, 1, 10)),
    domains: gl.domains,
    detail: gl.detail,
    gl,
    dospert,
    arab,
    compositeRule: psyRule,
    agreement: { diff: psyDiff, coherent: psyCoherent, threshold: PSY_INCONSISTENT_THRESHOLD, weights: { ...PSY_WEIGHTS } },
  };
  const toleranceBand = bandForPsyNormalized(stage2.normalized);

  // ----- Combine stages -----
  const toleranceScore = stage2.normalized;
  const diff = Math.abs(capacityScore - toleranceScore);
  let combined;
  let rule;
  if (diff <= 2) {
    combined = (capacityScore + toleranceScore) / 2;
    rule = 'میانگین دو مرحله (اختلاف دو مرحله حداکثر ۲ نمره)';
  } else {
    combined = 0.7 * Math.min(capacityScore, toleranceScore) + 0.3 * Math.max(capacityScore, toleranceScore);
    rule = 'وزن ۷۰٪ برای مرحله محدودکننده‌تر و ۳۰٪ برای مرحله دیگر';
  }
  const horizonCap = HORIZON_SCORE_CAPS[input.horizon] ?? null;
  let cappedByHorizon = false;
  if (horizonCap !== null && combined > horizonCap) {
    combined = horizonCap;
    cappedByHorizon = true;
  }
  const finalRaw = round1(clamp(combined, 1, 10));
  const riskScore = clamp(Math.round(finalRaw), 1, 10);
  const band = bandForScore(riskScore);

  // ----- Traits & flags -----
  const capabilitiesText = {
    'پایین': 'توان مالی پذیرش افت‌های قابل توجه سرمایه را ندارد؛ حفظ اصل سرمایه در اولویت است.',
    'نسبتاً پایین': 'توان مالی پذیرش نوسان محدود است و سبد باید عمدتاً بر دارایی‌های کم‌نوسان تکیه کند.',
    'متوسط': 'توان مالی پذیرش نوسان متوسط را دارد، مشروط به اینکه مبلغ سرمایه‌گذاری بخش عمده دارایی او نباشد.',
    'نسبتاً بالا': 'توان مالی مناسبی برای پذیرش نوسان و صبر در دوره‌های افت بازار دارد.',
    'بالا': 'توان مالی بالایی برای پذیرش نوسان و نگهداری بلندمدت دارایی‌های ریسکی دارد.',
  }[capacityLabel(capacityScore)];

  const lossTraitValue = maxLoss <= 15 ? 'حساسیت بالا به ضرر' : maxLoss <= 30 ? 'حساسیت متوسط به ضرر' : 'آستانه تحمل ضرر بالا';
  const lossTraitText = `سرمایه‌گذار اعلام کرده در صورت رسیدن افت سرمایه به ${formatPercent(maxLoss, 0)}، ادامه سرمایه‌گذاری متوقف شود؛ این عدد سقف ریسک قابل پذیرش سبد را تعیین می‌کند.`;

  const topDomain = [...gl.domains].sort((a, b) => b.pct - a.pct)[0];
  const dospertInv = dospert.domains.find((d) => d.key === 'investment');
  const dospertGam = dospert.domains.find((d) => d.key === 'gambling');
  const dospertTraitText = `در آزمون رفتاری DOSPERT، گرایش به ریسک‌های سرمایه‌گذاری ${formatPercent(dospertInv?.pct || 0, 0)} و گرایش به شرط‌بندی/سفته‌بازی ${formatPercent(dospertGam?.pct || 0, 0)} از حداکثر است.${(dospertGam?.pct || 0) > (dospertInv?.pct || 0) + 15 ? ' گرایش به سفته‌بازی بیشتر از ریسک‌های سرمایه‌گذاری سازنده است؛ سقف‌گذاری دقیق دارایی‌های پرنوسان ضروری است.' : ''}`;

  const arabDims = arab.domains || [];
  const arabHigh = [...arabDims].sort((a, b) => b.pct - a.pct)[0] || { label: '—', pct: 0 };
  const arabLow = [...arabDims].sort((a, b) => a.pct - b.pct)[0] || { label: '—', pct: 0 };
  const arabDrawdown = arabDims.find((d) => d.key === 'drawdown_behavior');
  const arabOverconf = arabDims.find((d) => d.key === 'overconfidence');
  const arabTraitText = `در ارزیابی عمیق ARAB (۱۲ گویه سناریومحور)، قوی‌ترین بُعد «${arabHigh.label}» با ${formatPercent(arabHigh.pct, 0)} و ضعیف‌ترین بُعد «${arabLow.label}» با ${formatPercent(arabLow.pct, 0)} از حداکثر است. این آزمون رفتار واقعی سرمایه‌گذار را در ضرر، افت بازار، اعتماد بیش از حد و عدم قطعیت می‌سنجد تا فاصله میان آنچه می‌گوید و آنچه در عمل انجام می‌دهد آشکار شود.`;

  const traits = [
    { key: 'tolerance', label: 'تحمل ریسک روان‌شناختی', value: toleranceBand.label, text: TOLERANCE_TEXT[toleranceBand.key] || '' },
    { key: 'capacity', label: 'ظرفیت مالی تحمل ریسک', value: capacityLabel(capacityScore), text: capabilitiesText },
    { key: 'loss', label: 'واکنش به ضرر', value: lossTraitValue, text: lossTraitText },
    { key: 'horizon', label: 'افق سرمایه‌گذاری', value: horizonLabel, text: HORIZON_TEXT[input.horizon] || '' },
    { key: 'behavior', label: 'سبک رفتاری غالب', value: topDomain.label, text: BEHAVIOR_TEXT[topDomain.key] || '' },
    { key: 'dospert', label: 'گرایش رفتاری به ریسک مالی (DOSPERT)', value: dospert.bandLabel, text: dospertTraitText },
    { key: 'arab', label: 'پروفایل عمیق رفتاری (ARAB)', value: arab.bandLabel, text: arabTraitText },
  ];

  const flags = [];
  if (!psyCoherent) {
    flags.push({ level: 'warn', text: `نمره آزمون‌های روان‌شناختی با هم فاصله دارند (گریبل-لیتون ${formatNumber(gl.normalized, 1)}، DOSPERT ${formatNumber(dospert.normalized, 1)} و ARAB ${formatNumber(arab.normalized, 1)} از ۱۰)؛ برای محاسبه تحمل روان‌شناختی، وزن بیشتری به کمترین نمره داده شد. بهتر است این تفاوت در گفت‌وگوی حضوری بررسی شود.` });
  }
  if (arabDrawdown && arabDrawdown.pct <= 40 && toleranceScore >= 6) {
    flags.push({ level: 'warn', text: `در آزمون عمیق ARAB، رفتار در افت‌های بازار ضعیف (${formatPercent(arabDrawdown.pct, 0)}) است؛ احتمال فروش هیجانی در ریزش‌ها وجود دارد. سقف دارایی‌های پرنوسان باید محافظه‌کارانه‌تر و ورود پله‌ای باشد.` });
  }
  if (arabOverconf && arabOverconf.pct <= 40) {
    flags.push({ level: 'warn', text: `در آزمون عمیق ARAB، اعتماد بیش از حد به پیش‌بینی بازار (${formatPercent(arabOverconf.pct, 0)}) دیده می‌شود؛ احتمال تمرکز بیش از حد روی یک دارایی یا نادیده گرفتن ریسک وجود دارد.` });
  }
  if (diff > 2) {
    if (toleranceScore > capacityScore) {
      flags.push({ level: 'warn', text: 'تحمل ریسک روان‌شناختی بالاتر از ظرفیت مالی است؛ نمره نهایی با وزن بیشتر بر ظرفیت مالی (عامل محدودکننده) محاسبه شد.' });
    } else {
      flags.push({ level: 'warn', text: 'ظرفیت مالی بالاتر از تحمل روان‌شناختی است؛ احتمال تصمیم هیجانی در افت‌های بازار وجود دارد؛ نمره نهایی بر تحمل روان‌شناختی تکیه دارد.' });
    }
  }
  if (cappedByHorizon) {
    flags.push({ level: 'warn', text: `نمره نهایی به دلیل افق سرمایه‌گذاری (${horizonLabel}) به سقف ${formatNumber(horizonCap)} از ۱۰ محدود شد.` });
  }
  if (input.horizon === 'short' && (input.goal === 'growth' || maxLoss >= 30)) {
    flags.push({ level: 'warn', text: 'افق کوتاه‌مدت با هدف رشد سرمایه یا تحمل ضرر بالا سازگار نیست؛ بهتر است هدف یا افق بازبینی شود.' });
  }
  if (maxLoss <= 15 && stage2.normalized >= 6) {
    flags.push({ level: 'warn', text: 'تحمل ضرر اعلام‌شده پایین با نمره روان‌شناختی بالا هم‌خوانی ندارد؛ رقم اعلام‌شده تحمل ضرر، مبنای سقف ریسک سبد قرار گرفت.' });
  }
  if (ratio > 0.75) {
    flags.push({ level: 'warn', text: 'بیش از ۷۵٪ کل سرمایه در معرض سرمایه‌گذاری است؛ ریسک نقدشوندگی و فشار روانی افت بازار بالا می‌رود.' });
  }
  if (maxLoss >= 100) {
    flags.push({ level: 'info', text: 'تحمل ضرر ۱۰۰٪ اعلام شده است؛ یعنی پذیرش از دست رفتن کل مبلغ سرمایه‌گذاری. این مورد باید با احتیاط و در گفت‌وگوی حضوری بازبینی شود.' });
  }
  if (age >= 60 && stage2.normalized >= 6.5) {
    flags.push({ level: 'info', text: 'با توجه به سن، دوره زمانی جبران افت‌های سنگین کوتاه‌تر است؛ سقف دارایی‌های ریسکی باید محافظه‌کارانه‌تر بررسی شود.' });
  }
  if (dospertGam && dospertInv && dospertGam.pct > dospertInv.pct + 15) {
    flags.push({ level: 'warn', text: 'در آزمون DOSPERT، گرایش به شرط‌بندی و سفته‌بازی بیش از گرایش به سرمایه‌گذاری سازنده است؛ سهم دارایی‌های پرنوسان (رمزارز و سهام سفته‌بازانه) باید محدود و پله‌ای باشد.' });
  }

  return {
    testVersion: TEST_VERSION,
    testVersions: { gl: GL_VERSION, dospert: DOSPERT_VERSION, arab: ARAB_VERSION },
    completedAt: now.toISOString(),
    age,
    birthJalali: { jy: input.birthYear, jm: input.birthMonth, jd: input.birthDay },
    birthLabel: formatJalaliLong(input.birthYear, input.birthMonth, input.birthDay),
    inputs: {
      job: input.job,
      jobOther: input.jobOther || '',
      jobLabel: input.job === 'other' && input.jobOther ? `سایر (${input.jobOther})` : jobLabel,
      goal: input.goal,
      goalLabel,
      goalDesc: input.goalDesc || '',
      horizon: input.horizon,
      horizonLabel,
      maxLoss,
      totalCapital,
      investAmount,
      isHomeowner: Boolean(input.isHomeowner),
      investRatioPct: round1(clamp(ratio, 0, 1) * 100),
    },
    stage1: { score: capacityScore, factors },
    stage2,
    combine: {
      rule,
      capacityScore,
      toleranceScore,
      diff: Math.round(diff * 10) / 10,
      horizonCap,
      cappedByHorizon,
      finalRaw,
      riskScore,
    },
    riskScore,
    band: { key: band.key, label: band.label, description: band.description },
    traits,
    flags,
  };
}
