// Macro-cycle overlays for the allocation engine.
//
// 1) Iran cycle regimes: recession / boom / inflation / neutral.
//    Iran's inflation is driven mainly by exchange-rate depreciation, budget deficits and sanctions
//    (IMF Working Paper WP/22/181, 2022). Studies on the Tehran Stock Exchange show that gold/coin is
//    a main hedge and safe haven (Journal of Money and Economy, 2021; Iranian Journal of Finance, 2023)
//    and that gold and the TSE index tend to receive the largest optimal weights (Asset Management
//    and Financing, 2025). Fixed-income funds are kept as the liquidity sleeve, not as an inflation hedge.
//
// 2) Martin Pring / Pring Turner six business-cycle stages (Pring, Investor's Guide to Active Asset
//    Allocation, 2006; Pring Turner, 2016). The sequence of turning points is:
//    bonds bottom (stage 1) -> stocks bottom (stage 2) -> commodities bottom (stage 3) ->
//    bonds peak (stage 4) -> stocks peak (stage 5) -> commodities peak (stage 6).
//    Mapping to our US sleeve: bonds -> fixed-income/international defensive funds (funds_us),
//    stocks -> us_stocks, commodities -> metals (gold/gold fund/silver).

export const IRAN_REGIMES = {
  neutral: {
    key: 'neutral',
    label: 'خنثی / بدون سوگیری چرخه‌ای',
    description: 'چرخه اقتصادی ایران رویکرد خنثی دارد؛ موتور تخصیص فقط بر نمره ریسک، افق و بودجه ریسک تکیه می‌کند.',
    riskyMul: 1,
    iranStockMul: 1,
    metalsMul: 1,
    fixedIncomeTilt: 0,
    goldShare: 50,
  },
  recession: {
    key: 'recession',
    label: 'رکود (رشد منفی و فشار نقدینگی)',
    description: 'در رکود، سهم دارایی‌های ریسکی و سهام ایران کاهش می‌یابد؛ صندوق درآمد ثابت و طلا برای حفظ ارزش و نقدشوندگی تقویت می‌شوند.',
    riskyMul: 0.75,
    iranStockMul: 0.75,
    metalsMul: 1.12,
    fixedIncomeTilt: 15,
    goldShare: 55,
  },
  boom: {
    key: 'boom',
    label: 'رونق (رشد پایدار و تقاضای سالم)',
    description: 'در رونق، سهم سهام ایران به‌صورت کنترل‌شده افزایش می‌یابد اما سقف افق و بودجه ریسک همچنان برقرار است.',
    riskyMul: 1.05,
    iranStockMul: 1.15,
    metalsMul: 0.95,
    fixedIncomeTilt: -10,
    goldShare: 50,
  },
  inflation: {
    key: 'inflation',
    label: 'تورم بالا و فشار ارزی',
    description: 'در تورم بالا و فشار ارزی، طلا و فلزات گرانبها (پوشش تورم و ارز) تقویت و سهم صندوق درآمد ثابت و دارایی‌های ریسکی کمی کاهش می‌یابد.',
    riskyMul: 0.9,
    iranStockMul: 0.95,
    metalsMul: 1.4,
    fixedIncomeTilt: -15,
    goldShare: 60,
  },
};

export const PRING_STAGES = {
  1: {
    stage: 1,
    label: 'مرحله ۱ — رکود؛ کف و شروع صعود اوراق قرضه',
    favored: 'اوراق قرضه و درآمد ثابت؛ احتیاط در سهام و کالا',
    description: 'اوراق قرضه صعودی است و سهام و کالا هنوز نزولی‌اند؛ سهم سهام آمریکا کاهش و سهم بخش درآمد ثابت/تدافعی افزایش می‌یابد.',
    usStockMul: 0.7,
    metalsMul: 1.1,
    fixedIncomeTilt: 10,
  },
  2: {
    stage: 2,
    label: 'مرحله ۲ — پایان رکود؛ کف و شروع صعود سهام',
    favored: 'سهام و اوراق قرضه',
    description: 'سهام زودتر از اقتصاد کف می‌سازد و همراه اوراق قرضه صعودی می‌شود؛ کالاها هنوز عقب‌اند. چینش متعادل سهام/درآمد ثابت مناسب است.',
    usStockMul: 0.95,
    metalsMul: 0.95,
    fixedIncomeTilt: 5,
  },
  3: {
    stage: 3,
    label: 'مرحله ۳ — اوایل رونق؛ هر سه بازار صعودی',
    favored: 'سهام (بیشترین وزن)، کالا و اوراق قرضه',
    description: 'هر سه بازار صعودی‌اند و اقتصاد در حال شتاب است؛ سهم سهام در بالاترین حد کنترل‌شده و کالاها نیز فعال‌اند.',
    usStockMul: 1,
    metalsMul: 1,
    fixedIncomeTilt: 0,
  },
  4: {
    stage: 4,
    label: 'مرحله ۴ — میانه رونق؛ تورم و افزایش نرخ بهره',
    favored: 'سهام دورهای و کالا؛ کاهش اوراق قرضه',
    description: 'اوراق قرضه به سقف رسیده و نرخ بهره بالا می‌رود؛ کالاها و سهام حساس به تورم (مواد پایه، انرژی) برتری دارند و سهم درآمد ثابت کاهش می‌یابد.',
    usStockMul: 0.9,
    metalsMul: 1.3,
    fixedIncomeTilt: -10,
  },
  5: {
    stage: 5,
    label: 'مرحله ۵ — پایان رونق؛ فشار تورمی و سخت‌گیری پولی',
    favored: 'کالا و نقد؛ کاهش سهام',
    description: 'سهام به سقف نزدیک می‌شود و اوراق قرضه نزولی است؛ کالاها و نقد برتری دارند. سهم سهام آمریکا محافظه‌کارانه کاهش می‌یابد.',
    usStockMul: 0.65,
    metalsMul: 1.3,
    fixedIncomeTilt: 5,
  },
  6: {
    stage: 6,
    label: 'مرحله ۶ — اوایل رکود؛ همه بازارها نزولی',
    favored: 'نقد و اوراق قرضه',
    description: 'هر سه بازار نزولی‌اند و ریسک رکود بالا است؛ سهم سهام و فلزات کاهش و سهم نقد/درآمد ثابت افزایش می‌یابد تا سرمایه حفظ شود.',
    usStockMul: 0.6,
    metalsMul: 0.85,
    fixedIncomeTilt: 15,
  },
};

export const PROFILE_MULTIPLIERS = {
  conservative: { riskyMul: 0.7, crypto: false },
  balanced: { riskyMul: 1, crypto: true },
  growth: { riskyMul: 1.1, crypto: true },
};

export function normalizeCycle(cycle) {
  const c = cycle && typeof cycle === 'object' ? cycle : {};
  const regimeKey = IRAN_REGIMES[c.iranRegime] ? c.iranRegime : 'neutral';
  const stageNum = Number(c.pringStage);
  const stage = PRING_STAGES[stageNum] ? stageNum : 3;
  return {
    iranRegime: regimeKey,
    iran: IRAN_REGIMES[regimeKey],
    pringStage: stage,
    pring: PRING_STAGES[stage],
  };
}
