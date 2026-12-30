// Stage 2 (psychological risk tolerance): Grable & Lytton 13-item Financial Risk Tolerance Scale.
// Source: Grable, J. E., & Lytton, R. H. (1999). Financial risk tolerance revisited: the development of a
// risk assessment instrument. Financial Services Review, 8(3), 163-181.
// Scoring and bands follow the original instrument. Monetary amounts are adapted proportionally for Iran
// (Toman); the structure and points of every item are unchanged.

export const GL_VERSION = 'GL-1999-v1.0';
export const DOSPERT_VERSION = 'DOSPERT-2002-FIN-v1.0';
export const ARAB_VERSION = 'ARAB-1.0';
export const TEST_VERSION = 'GL-1999+DOSPERT-2002+ARAB-1.0-v3.0';
export const TEST_NAME = 'Grable & Lytton (1999) + DOSPERT Financial (2002) + ARAB (2026)';
export const GL_MIN = 13;
export const GL_MAX = 47;

export const GL_BANDS = [
  { key: 'low', min: 13, max: 18, label: 'تحمل ریسک پایین' },
  { key: 'below_average', min: 19, max: 22, label: 'کمی کمتر از متوسط' },
  { key: 'average', min: 23, max: 28, label: 'متوسط' },
  { key: 'above_average', min: 29, max: 32, label: 'بیشتر از متوسط' },
  { key: 'high', min: 33, max: 47, label: 'تحمل ریسک بالا' },
];

// Descriptive sub-scales derived from item content (not an official G&L sub-scale).
export const DOMAIN_LABELS = {
  willingness: 'تمایل به ریسک در تصمیم‌های سرمایه‌گذاری',
  comfort: 'راحتی و تجربه در مواجهه با ریسک',
  speculation: 'تمایل به ریسک‌های سفته‌بازی و پرنوسان',
};

export const GL_QUESTIONS = [
  {
    id: 1,
    domain: 'comfort',
    text: 'به طور کلی، دوستان نزدیک شما شما را چگونه فردی در زمینه ریسک‌پذیری توصیف می‌کنند؟',
    options: [
      { key: 'a', text: 'یک قمارباز واقعی', points: 4 },
      { key: 'b', text: 'کسی که پس از انجام تحقیق کافی، ریسک می‌کند', points: 3 },
      { key: 'c', text: 'محتاط', points: 2 },
      { key: 'd', text: 'یک ریسک‌گریز واقعی', points: 1 },
    ],
  },
  {
    id: 2,
    domain: 'speculation',
    text: 'در یک مسابقه تلویزیونی هستید و می‌توانید یکی از گزینه‌های زیر را انتخاب کنید. کدام را انتخاب می‌کنید؟',
    options: [
      { key: 'a', text: '۱۰ میلیون تومان نقد', points: 1 },
      { key: 'b', text: '۵۰٪ شانس برنده شدن ۵۰ میلیون تومان', points: 2 },
      { key: 'c', text: '۲۵٪ شانس برنده شدن ۱۰۰ میلیون تومان', points: 3 },
      { key: 'd', text: '۵٪ شانس برنده شدن ۱ میلیارد تومان', points: 4 },
    ],
  },
  {
    id: 3,
    domain: 'comfort',
    text: 'به تازگی برای یک سفر «مادام‌العمر» پس‌انداز کرده‌اید. سه هفته پیش از سفر، شغل خود را از دست می‌دهید. چه می‌کنید؟',
    options: [
      { key: 'a', text: 'سفر را لغو می‌کنم', points: 1 },
      { key: 'b', text: 'سفر بسیار ساده‌تری می‌روم', points: 2 },
      { key: 'c', text: 'طبق برنامه سفر می‌روم، چون به این زمان برای آماده شدن برای یافتن شغل نیاز دارم', points: 3 },
      { key: 'd', text: 'سفر را طولانی‌تر و لوکس‌تر می‌کنم، چون شاید آخرین فرصت باشد', points: 4 },
    ],
  },
  {
    id: 4,
    domain: 'willingness',
    text: 'اگر به طور غیرمنتظره ۲۰۰ میلیون تومان برای سرمایه‌گذاری دریافت کنید، چه می‌کنید؟',
    options: [
      { key: 'a', text: 'آن را در حساب بانکی، صندوق پول یا سپرده تضمین‌شده قرار می‌دهم', points: 1 },
      { key: 'b', text: 'در اوراق قرضه یا صندوق‌های با درآمد ثابت با کیفیت بالا سرمایه‌گذاری می‌کنم', points: 2 },
      { key: 'c', text: 'در سهام یا صندوق‌های سهامی سرمایه‌گذاری می‌کنم', points: 3 },
    ],
  },
  {
    id: 5,
    domain: 'comfort',
    text: 'از نظر تجربه، چقدر برای سرمایه‌گذاری در سهام یا صندوق‌های سهامی راحت هستید؟',
    options: [
      { key: 'a', text: 'اصلاً راحت نیستم', points: 1 },
      { key: 'b', text: 'تا حدودی راحت هستم', points: 2 },
      { key: 'c', text: 'کاملاً راحت هستم', points: 3 },
    ],
  },
  {
    id: 6,
    domain: 'comfort',
    text: 'وقتی به کلمه «ریسک» فکر می‌کنید، کدام کلمه اول به ذهن‌تان می‌آید؟',
    options: [
      { key: 'a', text: 'ضرر', points: 1 },
      { key: 'b', text: 'عدم قطعیت', points: 2 },
      { key: 'c', text: 'فرصت', points: 3 },
      { key: 'd', text: 'هیجان', points: 4 },
    ],
  },
  {
    id: 7,
    domain: 'willingness',
    text: 'برخی کارشناسان پیش‌بینی می‌کنند قیمت دارایی‌های سخت مانند طلا، جواهرات، اشیای کلکسیونی و املاک افزایش می‌یابد؛ اما قیمت اوراق قرضه ممکن است کاهش یابد. کارشناسان معمولاً توافق دارند که اوراق قرضه دولتی نسبتاً ایمن هستند. بیشتر دارایی‌های سرمایه‌گذاری شما اکنون در اوراق قرضه دولتی با سود بالا است. چه می‌کنید؟',
    options: [
      { key: 'a', text: 'اوراق قرضه را نگه می‌دارم', points: 1 },
      { key: 'b', text: 'اوراق را می‌فروشم و نصف پول را در صندوق پول و نصف دیگر را در دارایی‌های سخت سرمایه‌گذاری می‌کنم', points: 2 },
      { key: 'c', text: 'اوراق را می‌فروشم و کل پول را در دارایی‌های سخت سرمایه‌گذاری می‌کنم', points: 3 },
      { key: 'd', text: 'اوراق را می‌فروشم، همه پول را در دارایی‌های سخت می‌گذارم و با وام‌گرفتن بیشتر می‌خرم', points: 4 },
    ],
  },
  {
    id: 8,
    domain: 'willingness',
    text: 'با توجه به بهترین و بدترین بازده چهار گزینه زیر، کدام را ترجیح می‌دهید؟',
    options: [
      { key: 'a', text: 'بهترین حالت: ۲۰ میلیون تومان سود؛ بدترین حالت: بدون سود و ضرر', points: 1 },
      { key: 'b', text: 'بهترین حالت: ۸۰ میلیون تومان سود؛ بدترین حالت: ۲۰ میلیون تومان ضرر', points: 2 },
      { key: 'c', text: 'بهترین حالت: ۲۶۰ میلیون تومان سود؛ بدترین حالت: ۸۰ میلیون تومان ضرر', points: 3 },
      { key: 'd', text: 'بهترین حالت: ۴۸۰ میلیون تومان سود؛ بدترین حالت: ۲۴۰ میلیون تومان ضرر', points: 4 },
    ],
  },
  {
    id: 9,
    domain: 'willingness',
    text: 'علاوه بر دارایی‌های فعلی‌تان، ۱۰ میلیون تومان به شما هدیه داده می‌شود. باید یکی را انتخاب کنید:',
    options: [
      { key: 'a', text: 'سود قطعی ۵ میلیون تومان', points: 1 },
      { key: 'b', text: '۵۰٪ شانس دریافت ۱۰ میلیون تومان و ۵۰٪ شانس دریافت هیچ چیز', points: 3 },
    ],
  },
  {
    id: 10,
    domain: 'willingness',
    text: 'علاوه بر دارایی‌های فعلی‌تان، ۲۰ میلیون تومان به شما داده شده است. باید یکی را انتخاب کنید:',
    options: [
      { key: 'a', text: 'ضرر قطعی ۵ میلیون تومان', points: 1 },
      { key: 'b', text: '۵۰٪ شانس از دست دادن ۱۰ میلیون تومان و ۵۰٪ شانس از دست دادن هیچ چیز', points: 3 },
    ],
  },
  {
    id: 11,
    domain: 'willingness',
    text: 'فرض کنید یکی از بستگان ۱ میلیارد تومان برای شما ارث گذاشته و در وصیت‌نامه شرط کرده تمام پول را در یکی از گزینه‌های زیر سرمایه‌گذاری کنید. کدام را انتخاب می‌کنید؟',
    options: [
      { key: 'a', text: 'حساب پس‌انداز یا صندوق پول / درآمد ثابت', points: 1 },
      { key: 'b', text: 'صندوقی که هم سهام و هم اوراق قرضه دارد', points: 2 },
      { key: 'c', text: 'سبدی از ۱۵ سهم شرکت‌های بورسی', points: 3 },
      { key: 'd', text: 'کالاهایی مانند طلا، نقره و نفت', points: 4 },
    ],
  },
  {
    id: 12,
    domain: 'willingness',
    text: 'اگر مجبور شوید ۲۰۰ میلیون تومان سرمایه‌گذاری کنید، کدام گزینه بیشتر برایتان جذاب است؟',
    options: [
      { key: 'a', text: '۶۰٪ کم‌خطر، ۳۰٪ متوسط‌خطر، ۱۰٪ پرخطر', points: 1 },
      { key: 'b', text: '۳۰٪ کم‌خطر، ۴۰٪ متوسط‌خطر، ۳۰٪ پرخطر', points: 2 },
      { key: 'c', text: '۱۰٪ کم‌خطر، ۴۰٪ متوسط‌خطر، ۵۰٪ پرخطر', points: 3 },
    ],
  },
  {
    id: 13,
    domain: 'speculation',
    text: 'دوست و همسایه مورد اعتماد شما، یک زمین‌شناس باتجربه، در حال جمع‌آوری گروهی از سرمایه‌گذاران برای تأمین مالی یک پروژه اکتشافی معدن طلاست. این پروژه در صورت موفقیت ۵۰ تا ۱۰۰ برابر سرمایه را بازمی‌گرداند، اما اگر معدن شکست بخورد، کل سرمایه بی‌ارزش می‌شود. دوست شما احتمال موفقیت را فقط ۲۰٪ برآورد می‌کند. اگر پول داشتید، چقدر سرمایه‌گذاری می‌کردید؟',
    options: [
      { key: 'a', text: 'هیچ مبلغی', points: 1 },
      { key: 'b', text: 'معادل یک ماه حقوق', points: 2 },
      { key: 'c', text: 'معادل سه ماه حقوق', points: 3 },
      { key: 'd', text: 'معادل شش ماه حقوق', points: 4 },
    ],
  },
];

/**
 * Scores the 13 G&L answers.
 * @param {Record<string, string>} answers keys "1".."13", values "a".."d"
 */
export function scoreGl(answers) {
  if (!answers || typeof answers !== 'object') {
    throw new Error('پاسخ‌های تست ریسک ناقص است.');
  }
  let raw = 0;
  const domains = {};
  const detail = [];

  for (const q of GL_QUESTIONS) {
    const ans = answers[String(q.id)] ?? answers[q.id];
    const option = q.options.find((o) => o.key === ans);
    if (!option) {
      throw new Error(`پاسخ سوال ${q.id} تست ریسک معتبر نیست.`);
    }
    const maxPoints = Math.max(...q.options.map((o) => o.points));
    raw += option.points;
    if (!domains[q.domain]) domains[q.domain] = { earned: 0, max: 0 };
    domains[q.domain].earned += option.points;
    domains[q.domain].max += maxPoints;
    detail.push({ id: q.id, answer: option.key, points: option.points, maxPoints });
  }

  const band = GL_BANDS.find((b) => raw >= b.min && raw <= b.max) || GL_BANDS[0];
  const normalized = Math.round((1 + ((raw - GL_MIN) / (GL_MAX - GL_MIN)) * 9) * 10) / 10;
  const domainList = Object.keys(DOMAIN_LABELS).map((key) => {
    const d = domains[key] || { earned: 0, max: 0 };
    const pct = d.max ? Math.round((d.earned / d.max) * 100) : 0;
    return {
      key,
      label: DOMAIN_LABELS[key],
      earned: d.earned,
      max: d.max,
      pct,
      score: Math.round(pct) / 10,
    };
  });

  return {
    raw,
    min: GL_MIN,
    max: GL_MAX,
    bandKey: band.key,
    bandLabel: band.label,
    normalized,
    domains: domainList,
    detail,
  };
}

// ---------------------------------------------------------------------------
// Test 2 (behavioral): DOSPERT — Financial risk-taking subscale.
// Source: Weber, E. U., Blais, A.-R., & Betz, N. E. (2002). A domain-specific risk-attitude scale:
// Measuring risk perceptions and risk behaviors. Journal of Behavioral Decision Making, 15(4), 263-290.
// Revised 30-item version: Blais, A.-R., & Weber, E. U. (2006). Judgment and Decision Making, 1(1), 33-47.
// Six financial items (3 investment + 3 gambling) with the original 5-point likelihood scale.
// Items are translated to Persian and kept in substance; no item is added or removed.
// ---------------------------------------------------------------------------

export const DOSPERT_MIN = 6;
export const DOSPERT_MAX = 30;
export const DOSPERT_VERSION_LABEL = 'DOSPERT 6-Item Financial Subscale (2002)';

export const DOSPERT_BANDS = [
  { key: 'low', min: 6, max: 11, label: 'پایین' },
  { key: 'below_average', min: 12, max: 16, label: 'کمی کمتر از متوسط' },
  { key: 'average', min: 17, max: 20, label: 'متوسط' },
  { key: 'above_average', min: 21, max: 24, label: 'بیشتر از متوسط' },
  { key: 'high', min: 25, max: 30, label: 'بالا' },
];

export const DOSPERT_DOMAIN_LABELS = {
  investment: 'سرمایه‌گذاری (پذیرش ریسک مالی سازنده)',
  gambling: 'شرط‌بندی و سفته‌بازی (ریسک‌های پرنوسان)',
};

const DOSPERT_OPTIONS = [
  { key: 'a', text: 'خیلی بعید است', points: 1 },
  { key: 'b', text: 'تا حدودی بعید است', points: 2 },
  { key: 'c', text: 'مطمئن نیستم', points: 3 },
  { key: 'd', text: 'تا حدودی محتمل است', points: 4 },
  { key: 'e', text: 'خیلی محتمل است', points: 5 },
];

export const DOSPERT_QUESTIONS = [
  {
    id: 1,
    domain: 'investment',
    text: 'سرمایه‌گذاری ۱۰٪ از درآمد سالانه در یک صندوق سرمایه‌گذاری با رشد متعادل؛ چقدر احتمال دارد این کار را انجام دهید؟',
    options: DOSPERT_OPTIONS,
  },
  {
    id: 2,
    domain: 'investment',
    text: 'سرمایه‌گذاری ۵٪ از درآمد سالانه در یک سهام بسیار پرنوسان و سفته‌بازانه؛ چقدر احتمال دارد این کار را انجام دهید؟',
    options: DOSPERT_OPTIONS,
  },
  {
    id: 3,
    domain: 'investment',
    text: 'سرمایه‌گذاری ۱۰٪ از درآمد سالانه در یک کسب‌وکار جدید؛ چقدر احتمال دارد این کار را انجام دهید؟',
    options: DOSPERT_OPTIONS,
  },
  {
    id: 4,
    domain: 'gambling',
    text: 'شرط‌بندی معادل درآمد یک روز در مسابقات اسب‌دوانی (به صورت فرضی)؛ چقدر احتمال دارد این کار را انجام دهید؟',
    options: DOSPERT_OPTIONS,
  },
  {
    id: 5,
    domain: 'gambling',
    text: 'شرط‌بندی معادل درآمد یک روز در یک بازی پوکر با شرط بالا (به صورت فرضی)؛ چقدر احتمال دارد این کار را انجام دهید؟',
    options: DOSPERT_OPTIONS,
  },
  {
    id: 6,
    domain: 'gambling',
    text: 'شرط‌بندی معادل درآمد یک روز روی نتیجه یک رویداد ورزشی (به صورت فرضی)؛ چقدر احتمال دارد این کار را انجام دهید؟',
    options: DOSPERT_OPTIONS,
  },
];

export function bandForDospertNormalized(normalized) {
  const n = Number(normalized) || 0;
  // Cut-points follow the raw-score bands: 6-11, 12-16, 17-20, 21-24, 25-30.
  if (n <= 3.0) return DOSPERT_BANDS[0];
  if (n <= 5.0) return DOSPERT_BANDS[1];
  if (n <= 6.4) return DOSPERT_BANDS[2];
  if (n <= 8.0) return DOSPERT_BANDS[3];
  return DOSPERT_BANDS[4];
}

/**
 * Scores the 6 DOSPERT financial answers.
 * @param {Record<string, string>} answers keys "1".."6", values "a".."e"
 */
export function scoreDospert(answers) {
  if (!answers || typeof answers !== 'object') {
    throw new Error('پاسخ‌های تست دوم ریسک ناقص است.');
  }
  let raw = 0;
  const domains = {};
  const detail = [];

  for (const q of DOSPERT_QUESTIONS) {
    const ans = answers[String(q.id)] ?? answers[q.id];
    const option = q.options.find((o) => o.key === ans);
    if (!option) {
      throw new Error(`پاسخ سوال ${q.id} تست دوم ریسک معتبر نیست.`);
    }
    const maxPoints = Math.max(...q.options.map((o) => o.points));
    raw += option.points;
    if (!domains[q.domain]) domains[q.domain] = { earned: 0, max: 0 };
    domains[q.domain].earned += option.points;
    domains[q.domain].max += maxPoints;
    detail.push({ id: q.id, answer: option.key, points: option.points, maxPoints });
  }

  const normalized = Math.round((1 + ((raw - DOSPERT_MIN) / (DOSPERT_MAX - DOSPERT_MIN)) * 9) * 10) / 10;
  const band = bandForDospertNormalized(normalized);
  const domainList = Object.keys(DOSPERT_DOMAIN_LABELS).map((key) => {
    const d = domains[key] || { earned: 0, max: 0 };
    const pct = d.max ? Math.round((d.earned / d.max) * 100) : 0;
    return {
      key,
      label: DOSPERT_DOMAIN_LABELS[key],
      earned: d.earned,
      max: d.max,
      pct,
      score: Math.round(pct) / 10,
    };
  });

  return {
    raw,
    min: DOSPERT_MIN,
    max: DOSPERT_MAX,
    bandKey: band.key,
    bandLabel: band.label,
    normalized,
    domains: domainList,
    detail,
  };
}

// ---------------------------------------------------------------------------
// Test 3 (deep behavioral profile): ARAB — Advanced Risk Attitude & Behavioral Bias.
// A scenario-based, 12-item instrument in four dimensions:
//   loss_aversion, drawdown_behavior, overconfidence, risk_perception (3 items each).
// It is designed to catch the gap between what an investor says and how they would
// actually behave under losses and uncertainty. Scoring: each item 1-4 points,
// raw 12-48, linear mapping to the 1-10 scale, plus per-dimension percentages.
// ---------------------------------------------------------------------------

export const ARAB_MIN = 12;
export const ARAB_MAX = 48;

export const ARAB_BANDS = [
  { key: 'low', min: 12, max: 19, label: 'تحمل ریسک پایین' },
  { key: 'below_average', min: 20, max: 24, label: 'کمی کمتر از متوسط' },
  { key: 'average', min: 25, max: 30, label: 'متوسط' },
  { key: 'above_average', min: 31, max: 37, label: 'بیشتر از متوسط' },
  { key: 'high', min: 38, max: 48, label: 'تحمل ریسک بالا' },
];

export const ARAB_DOMAIN_LABELS = {
  loss_aversion: 'واکنش به ضرر (تقارن سود و ضرر)',
  drawdown_behavior: 'رفتار در افت‌های بازار',
  overconfidence: 'اعتماد به نفس و واقع‌بینی نسبت به بازار',
  risk_perception: 'ادراک عدم قطعیت و ریسک‌های ناشناخته',
};

export const ARAB_QUESTIONS = [
  {
    id: 1,
    domain: 'loss_aversion',
    text: '۱۰۰ میلیون تومان سرمایه شما ۲۰٪ افت کرده است. در عمل چه می‌کنید؟',
    options: [
      { key: 'a', text: 'فوری می‌فروشم تا بیشتر ضرر نکنم', points: 1 },
      { key: 'b', text: 'بخش زیادی را می‌فروشم و نقد نگه می‌دارم', points: 2 },
      { key: 'c', text: 'می‌مانم و بازار را دنبال می‌کنم', points: 3 },
      { key: 'd', text: 'می‌مانم و با هدف بلندمدت، خرید پله‌ای هم انجام می‌دهم', points: 4 },
    ],
  },
  {
    id: 2,
    domain: 'loss_aversion',
    text: 'کدام جمله درباره ضرر و سود بیشتر شبیه شماست؟',
    options: [
      { key: 'a', text: 'چشم‌پوشی از یک ضرر، حتی کوچک، برایم بسیار سخت‌تر از چشم‌پوشی از یک سود هم‌اندازه است', points: 1 },
      { key: 'b', text: 'ضرر برایم کمی سنگین‌تر از سود هم‌اندازه است', points: 2 },
      { key: 'c', text: 'سود و ضرر هم‌اندازه را تقریباً برابر می‌بینم', points: 3 },
      { key: 'd', text: 'برای رسیدن به سود بزرگ‌تر، پذیرش ضرر هم‌اندازه را عادی می‌دانم', points: 4 },
    ],
  },
  {
    id: 3,
    domain: 'loss_aversion',
    text: 'یک سرمایه‌گذاری ۱۰۰ میلیون تومانی با نوسان را در نظر بگیرید. کدام گزینه را انتخاب می‌کنید؟',
    options: [
      { key: 'a', text: 'سود قطعی ۵ میلیون تومان', points: 1 },
      { key: 'b', text: '۵۰٪ سود ۱۰ میلیون تومان و ۵۰٪ بدون سود و ضرر', points: 2 },
      { key: 'c', text: '۵۰٪ سود ۲۰ میلیون تومان و ۵۰٪ ضرر ۵ میلیون تومان', points: 3 },
      { key: 'd', text: '۳۰٪ سود ۴۰ میلیون تومان و ۷۰٪ ضرر ۱۰ میلیون تومان', points: 4 },
    ],
  },
  {
    id: 4,
    domain: 'drawdown_behavior',
    text: 'بازار سهام ۳۰٪ ریزش کرده و سبد شما ۲۵٪ افت کرده است. واکنش واقعی شما چیست؟',
    options: [
      { key: 'a', text: 'کل سبد را می‌فروشم و نقد می‌کنم', points: 1 },
      { key: 'b', text: 'بخش ریسکی را می‌فروشم و به صندوق درآمد ثابت می‌روم', points: 2 },
      { key: 'c', text: 'صبر می‌کنم و دست به سبد نمی‌زنم', points: 3 },
      { key: 'd', text: 'صبر می‌کنم و طبق برنامه، خرید پله‌ای را ادامه می‌دهم', points: 4 },
    ],
  },
  {
    id: 5,
    domain: 'drawdown_behavior',
    text: 'اگر سبد شما ۴۰٪ افت کند و دو سال طول بکشد تا به سود برگردد، چه می‌کنید؟',
    options: [
      { key: 'a', text: 'پیش از رسیدن زیان به ۱۰٪ خارج می‌شوم', points: 1 },
      { key: 'b', text: 'در زیان ۲۰٪ خارج می‌شوم', points: 2 },
      { key: 'c', text: 'تا بازگشت به سود صبر می‌کنم و در افت‌ها پله‌ای خرید می‌کنم', points: 3 },
      { key: 'd', text: 'بدون تغییر نگه می‌دارم و در صورت امکان سرمایه بیشتری هم وارد می‌کنم', points: 4 },
    ],
  },
  {
    id: 6,
    domain: 'drawdown_behavior',
    text: 'نوسان سبد را چند وقت یک‌بار بررسی می‌کنید و چقدر بر تصمیم شما اثر می‌گذارد؟',
    options: [
      { key: 'a', text: 'هر روز بررسی می‌کنم و با افت‌های کوچک نگران می‌شوم', points: 1 },
      { key: 'b', text: 'هفتگی بررسی می‌کنم و با افت‌ها کمی نگران می‌شوم', points: 2 },
      { key: 'c', text: 'ماهانه بررسی می‌کنم و معمولاً تصمیمم را تغییر نمی‌دهم', points: 3 },
      { key: 'd', text: 'به‌ندرت بررسی می‌کنم و برنامه بلندمدت را حفظ می‌کنم', points: 4 },
    ],
  },
  {
    id: 7,
    domain: 'overconfidence',
    text: 'توان خود را در پیش‌بینی آینده بازار چگونه می‌بینید؟',
    options: [
      { key: 'a', text: 'فکر می‌کنم تقریباً همیشه می‌توانم زمان مناسب خرید و فروش را تشخیص دهم', points: 1 },
      { key: 'b', text: 'اغلب اوقات نظر من درست است', points: 2 },
      { key: 'c', text: 'به‌اندازه دیگران احتمال خطا دارم', points: 3 },
      { key: 'd', text: 'بازار را غیرقابل پیش‌بینی می‌دانم و بر تنوع و برنامه تکیه می‌کنم', points: 4 },
    ],
  },
  {
    id: 8,
    domain: 'overconfidence',
    text: 'اگر فرصت سرمایه‌گذاری خوبی در یک دارایی خاص پیدا کنید، چه سهمی از سبد را به آن می‌دهید؟',
    options: [
      { key: 'a', text: 'تا ۵۰٪ سبد', points: 1 },
      { key: 'b', text: 'تا ۳۰٪ سبد', points: 2 },
      { key: 'c', text: 'تا ۱۵٪ سبد', points: 3 },
      { key: 'd', text: 'حداکثر ۵٪ تا ۱۰٪ سبد', points: 4 },
    ],
  },
  {
    id: 9,
    domain: 'overconfidence',
    text: 'تجربه و دانش مالی خود را چقدر ارزیابی می‌کنید؟',
    options: [
      { key: 'a', text: 'بسیار بالا؛ نیازی به مشاوره ندارم', points: 1 },
      { key: 'b', text: 'نسبتاً بالا', points: 2 },
      { key: 'c', text: 'متوسط؛ از مشاوره استفاده می‌کنم', points: 3 },
      { key: 'd', text: 'محدود؛ برنامه‌ریزی حرفه‌ای را ضروری می‌دانم', points: 4 },
    ],
  },
  {
    id: 10,
    domain: 'risk_perception',
    text: 'چقدر با سرمایه‌گذاری در دارایی‌های تازه و کم‌شناخته راحت هستید؟',
    options: [
      { key: 'a', text: 'اصلاً؛ فقط دارایی‌های شناخته‌شده', points: 1 },
      { key: 'b', text: 'کم', points: 2 },
      { key: 'c', text: 'تا حدی', points: 3 },
      { key: 'd', text: 'کاملاً، حتی با سهم کوچک و کنترل‌شده', points: 4 },
    ],
  },
  {
    id: 11,
    domain: 'risk_perception',
    text: 'سرمایه‌گذاری‌ای با پتانسیل سود ۵۰٪ وجود دارد، اما داده کافی برای تحلیل آن در دست نیست. چه می‌کنید؟',
    options: [
      { key: 'a', text: 'وارد نمی‌شوم', points: 1 },
      { key: 'b', text: 'مبلغ بسیار کمی امتحان می‌کنم', points: 2 },
      { key: 'c', text: 'مبلغ متوسطی اختصاص می‌دهم', points: 3 },
      { key: 'd', text: 'بخش قابل توجهی از پول ریسک‌پذیر را می‌گذارم', points: 4 },
    ],
  },
  {
    id: 12,
    domain: 'risk_perception',
    text: 'کدام جمله درباره عدم قطعیت بازار بیشتر شبیه شماست؟',
    options: [
      { key: 'a', text: 'تا وقتی همه چیز قطعی نشود وارد نمی‌شوم', points: 1 },
      { key: 'b', text: 'فقط با تحلیل دقیق و شرایط روشن وارد می‌شوم', points: 2 },
      { key: 'c', text: 'با وجود عدم قطعیت، با مبلغ کنترل‌شده وارد می‌شوم', points: 3 },
      { key: 'd', text: 'عدم قطعیت بخش طبیعی سرمایه‌گذاری است و فرصت می‌سازد', points: 4 },
    ],
  },
];

export function bandForArabNormalized(normalized) {
  const n = Number(normalized) || 0;
  // Cut-points follow the raw-score bands: 12-19, 20-24, 25-30, 31-37, 38-48.
  if (n <= 2.75) return ARAB_BANDS[0];
  if (n <= 4.0) return ARAB_BANDS[1];
  if (n <= 5.5) return ARAB_BANDS[2];
  if (n <= 7.25) return ARAB_BANDS[3];
  return ARAB_BANDS[4];
}

/**
 * Scores the 12 ARAB answers.
 * @param {Record<string, string>} answers keys "1".."12", values "a".."d"
 */
export function scoreArab(answers) {
  if (!answers || typeof answers !== 'object') {
    throw new Error('پاسخ‌های تست سوم ریسک ناقص است.');
  }
  let raw = 0;
  const domains = {};
  const detail = [];

  for (const q of ARAB_QUESTIONS) {
    const ans = answers[String(q.id)] ?? answers[q.id];
    const option = q.options.find((o) => o.key === ans);
    if (!option) {
      throw new Error(`پاسخ سوال ${q.id} تست سوم ریسک معتبر نیست.`);
    }
    const maxPoints = Math.max(...q.options.map((o) => o.points));
    raw += option.points;
    if (!domains[q.domain]) domains[q.domain] = { earned: 0, max: 0 };
    domains[q.domain].earned += option.points;
    domains[q.domain].max += maxPoints;
    detail.push({ id: q.id, answer: option.key, points: option.points, maxPoints });
  }

  const normalized = Math.round((1 + ((raw - ARAB_MIN) / (ARAB_MAX - ARAB_MIN)) * 9) * 10) / 10;
  const band = bandForArabNormalized(normalized);
  const domainList = Object.keys(ARAB_DOMAIN_LABELS).map((key) => {
    const d = domains[key] || { earned: 0, max: 0 };
    const pct = d.max ? Math.round((d.earned / d.max) * 100) : 0;
    return {
      key,
      label: ARAB_DOMAIN_LABELS[key],
      earned: d.earned,
      max: d.max,
      pct,
      score: Math.round(pct) / 10,
    };
  });

  return {
    raw,
    min: ARAB_MIN,
    max: ARAB_MAX,
    bandKey: band.key,
    bandLabel: band.label,
    normalized,
    domains: domainList,
    detail,
  };
}
