// Core market definitions and their sub-sections for the portfolio allocation engine.

export const CORE_MARKETS = [
  {
    id: 'iran_stocks',
    name: 'بورس ایران',
    kind: 'core',
    riskLevel: 7,
    description: 'سهام شرکت‌های پذیرفته‌شده در بورس و فرابورس ایران',
  },
  {
    id: 'us_stocks',
    name: 'بورس آمریکا',
    kind: 'core',
    riskLevel: 6,
    description: 'سهام شرکت‌های آمریکایی (از طریق کارگزاری بین‌المللی یا صندوق‌های پوشش‌دهنده)',
  },
  {
    id: 'funds',
    name: 'صندوق‌های سرمایه‌گذاری',
    kind: 'core',
    riskLevel: 3,
    description: 'تمرکز اصلی بر صندوق‌های ایران (درآمد ثابت، سهامی و مختلط) با سهم کوچک‌تر صندوق‌های آمریکا',
  },
  {
    id: 'metals',
    name: 'فلزات گرانبها',
    kind: 'core',
    riskLevel: 5,
    description: 'طلا، سکه، صندوق طلا و نقره به عنوان پوشش تورم و کاهش نوسان سبد',
  },
  {
    id: 'crypto',
    name: 'رمزارز',
    kind: 'core',
    riskLevel: 9,
    description: 'دارایی‌های دیجیتال؛ حداکثر ۱۰٪ کل سبد و تنها در پروفایل‌های متوسط به بالا',
  },
];

export const CORE_IDS = CORE_MARKETS.map((m) => m.id);

// Sub-sections of core markets. Every sub-section can be enabled/disabled by the advisor separately.
export const MARKET_SUBS = {
  funds: [
    { key: 'funds_iran_fixed', label: 'صندوق‌های درآمد ثابت (ایران)' },
    { key: 'funds_iran_equity', label: 'صندوق‌های سهامی و مختلط (ایران)' },
    { key: 'funds_us', label: 'صندوق‌های بین‌المللی / آمریکا' },
  ],
  metals: [
    { key: 'metals_gold', label: 'طلا و سکه' },
    { key: 'metals_gold_fund', label: 'صندوق طلا' },
    { key: 'metals_silver', label: 'نقره' },
  ],
};

export const ALL_SUB_IDS = Object.values(MARKET_SUBS).flat().map((s) => s.key);

export function subsForMarket(id) {
  return MARKET_SUBS[id] || [];
}

export function isValidSubId(id) {
  return ALL_SUB_IDS.includes(String(id));
}

export function subLabel(key) {
  for (const list of Object.values(MARKET_SUBS)) {
    const found = list.find((s) => s.key === key);
    if (found) return found.label;
  }
  return String(key);
}

export function normalizeMarkets(markets) {
  const list = Array.isArray(markets) ? markets : [];
  const byId = new Map(list.map((m) => [m.id, m]));
  const result = [];
  for (const core of CORE_MARKETS) {
    const found = byId.get(core.id);
    result.push({ ...core, ...(found || {}), kind: 'core' });
    byId.delete(core.id);
  }
  for (const m of byId.values()) {
    if (!m || !m.id) continue;
    result.push({
      id: String(m.id),
      name: String(m.name || m.id),
      kind: m.kind === 'core' ? 'core' : 'custom',
      riskLevel: Number(m.riskLevel) || 5,
      maxWeight: Number(m.maxWeight) || 10,
      description: String(m.description || ''),
    });
  }
  return result;
}
