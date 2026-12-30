// HTTP server (Bun.serve). Serves the investor form, the admin panel and JSON APIs.

import path from 'node:path';
import { writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import {
  getSetting, setSetting, deleteSetting, listMarkets, getMarket, countCustomMarkets,
  addCustomMarket, updateCustomMarket, deleteCustomMarket,
  insertSubmission, listSubmissionSummaries, getSubmission,
  updatePortfolioState, deleteSubmission, pendingAiIds,
  createInvite, getInviteByToken, listInvites, revokeInvite, touchInvite, bindInviteDevice,
  addHistory, listHistory, setSubmissionLocked, markReportEmailed,
  createPasswordReset, findPasswordReset, consumePasswordReset, clearPasswordResets,
} from './db.js';
import { createAuth, COOKIE_NAME } from './auth.js';
import { validateSubmission, toInt, MAX_AMOUNT } from './validate.js';
import { computeRiskAssessment } from './core/risk.js';
import { ALL_SUB_IDS, isValidSubId, subLabel } from './core/markets.js';
import { TEST_VERSION, GL_VERSION, DOSPERT_VERSION, ARAB_VERSION } from './core/riskTest.js';
import { resolvePortfolio } from './portfolio.js';
import {
  isLlmConfigured, llmInfo, runAnalysisForSubmission, enqueueAnalysis, notifyTelegram,
  sendReportEmail, sendMail, emailInfo,
} from './ai.js';
import { buildReportText } from './report.js';
import { formatDateTimeFa, toJalali } from './core/jalaali.js';
import { toFaDigits } from './core/format.js';

const ROOT = path.resolve(import.meta.dir, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const CORE_DIR = path.join(ROOT, 'src', 'core');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';
// Hostname shown in console/links: prefer the public URL host when it is set so
// that users on other devices (e.g. phones on the same Wi-Fi) get a usable address.
const DISPLAY_HOST = (() => {
  const pub = (process.env.ADMIN_PUBLIC_URL || '').trim();
  if (pub) { try { return new URL(pub).hostname; } catch { /* ignore */ } }
  return HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
})();
const BRAND = 'Mrcapitali';
const RETEST_MONTHS = 6;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const DATA_ROOT = path.resolve(process.env.DATA_DIR || 'data');
const BRAND_DIR = path.join(DATA_ROOT, 'brand');
const DEVICE_COOKIE = 'pfa_dev';
const CONSENT_COOKIE = 'pfa_agree';
const sha256hex = (s) => createHash('sha256').update(String(s)).digest('hex');

const auth = createAuth({ getSetting, setSetting });
const { generatedPassword } = await auth.init();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });
}

function isHttps(req) {
  return req.url.startsWith('https://') || req.headers.get('x-forwarded-proto') === 'https';
}

async function serveFile(filePath) {
  const file = Bun.file(filePath);
  if (!(await file.exists())) return null;
  const ext = path.extname(filePath).toLowerCase();
  return new Response(file, {
    headers: {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function serveHtml(filePath) {
  const file = Bun.file(filePath);
  if (!(await file.exists())) return null;
  return new Response(file, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS },
  });
}

function cookieValue(req, name) {
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

let serverRef = null;
function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = req.headers.get('x-forwarded-for');
    if (xff) return xff.split(',')[0].trim().slice(0, 64);
    const real = req.headers.get('x-real-ip');
    if (real) return real.trim().slice(0, 64);
  }
  try { return serverRef?.requestIP(req)?.address || 'unknown'; } catch { return 'unknown'; }
}

async function readJson(req) {
  if (req.headers.get('content-length') === '0') return {};
  try {
    const body = await req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

async function isAdmin(req) {
  return await auth.verifySession(cookieValue(req, COOKIE_NAME));
}

// Block cross-site state-changing API calls (CSRF defence in addition to SameSite cookies).
function sameOrigin(req, url) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const allowed = new Set([url.origin]);
  const pub = (process.env.ADMIN_PUBLIC_URL || '').trim();
  if (pub) {
    try { allowed.add(new URL(pub).origin); } catch { /* ignore malformed value */ }
  }
  return allowed.has(origin);
}

// ---------------------------------------------------------------------------
// Rate limits (in-memory)
// ---------------------------------------------------------------------------
function makeLimiter(windowMs, max) {
  const hits = new Map();
  return (ip) => {
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) hits.clear();
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}
const submitAllowed = makeLimiter(60 * 60 * 1000, 30);
const adminApiAllowed = makeLimiter(60 * 1000, 600);
const resetRequestAllowed = makeLimiter(60 * 60 * 1000, 8);

// The recovery link is valid for 30 minutes and can be used once.
const RESET_TTL_MS = 30 * 60 * 1000;

function saveRecoveryLinkLocally(resetUrl) {
  const dir = path.resolve(process.env.DATA_DIR || 'data');
  const file = path.join(dir, 'recovery-link.txt');
  const text = `Mrcapitali — لینک بازیابی رمز پنل مدیریت\n${resetUrl}\n(اعتبار: ۳۰ دقیقه، یک‌بار مصرف)\n`;
  try {
    writeFileSync(file, text, 'utf8');
  } catch (err) {
    console.error('Could not write recovery link file:', err?.message || err);
  }
  console.log('────────────────────────────────────────────────────────');
  console.log('  لینک بازیابی رمز پنل مدیریت (۳۰ دقیقه اعتبار):');
  console.log(`  ${resetUrl}`);
  console.log(`  این لینک در فایل ${file} هم ذخیره شد.`);
  console.log('────────────────────────────────────────────────────────');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function publicBase(url) {
  const fromDb = ((await getSetting('public_base_url')) || '').trim();
  const fromEnv = (process.env.ADMIN_PUBLIC_URL || '').trim();
  return (fromDb || fromEnv || url.origin).replace(/\/+$/, '');
}

function retestInfo(createdAt, now = Date.now()) {
  const created = new Date(createdAt);
  const due = new Date(created);
  due.setMonth(due.getMonth() + RETEST_MONTHS);
  const dueMs = due.getTime();
  return {
    months: RETEST_MONTHS,
    dueAt: due.toISOString(),
    dueAtFa: formatDateTimeFa(due.toISOString()),
    overdue: dueMs < now,
    dueSoon: dueMs >= now && dueMs - now <= 30 * 24 * 60 * 60 * 1000,
  };
}

const FORM_PATH = '/financial-psychology-test';

async function formLinkFor(url, token) {
  return `${await publicBase(url)}${FORM_PATH}/${token}`;
}

async function inviteLink(url, invite) {
  let status = 'active';
  if (invite.revokedAt) status = 'revoked';
  else if (new Date(invite.expiresAt).getTime() <= Date.now()) status = 'expired';
  return {
    ...invite,
    status,
    bound: Boolean(invite.deviceHash),
    link: await formLinkFor(url, invite.token),
    expiresAtFa: formatDateTimeFa(invite.expiresAt),
    createdAtFa: formatDateTimeFa(invite.createdAt),
    lastUsedAtFa: invite.lastUsedAt ? formatDateTimeFa(invite.lastUsedAt) : null,
  };
}

async function siteEnabled() {
  return (await getSetting('site_enabled')) !== '0';
}

function customLogoFile() {
  try {
    const files = readdirSync(BRAND_DIR);
    const found = files.find((f) => /^logo\.(jpg|jpeg|png|webp)$/i.test(f));
    if (found) return path.join(BRAND_DIR, found);
  } catch { /* brand dir missing */ }
  return null;
}

async function logoUrl() {
  const v = (await getSetting('logo_updated_at')) || '0';
  return `/assets/brand-logo?v=${v}`;
}

function deviceCookieHeader(token, req) {
  const secure = isHttps(req) ? '; Secure' : '';
  return `${DEVICE_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${5 * 365 * 24 * 60 * 60}${secure}`;
}

// Invite links work on one device only: the first device that opens the link is bound to it.
async function checkInviteDevice(req, invite) {
  const raw = cookieValue(req, DEVICE_COOKIE);
  const token = raw && /^[a-f0-9]{32,64}$/.test(raw) ? raw : null;
  const hash = token ? sha256hex(token) : null;
  if (!invite.deviceHash) {
    const useToken = token || randomBytes(24).toString('hex');
    const bound = await bindInviteDevice(invite.id, sha256hex(useToken));
    if (bound) return { ok: true, setCookie: token ? null : deviceCookieHeader(useToken, req) };
    // Another request bound it at the same time: re-read and compare.
    const fresh = await getInviteByToken(invite.token);
    if (fresh && fresh.deviceHash && hash && fresh.deviceHash === hash) return { ok: true, setCookie: null };
    return { ok: false };
  }
  if (hash && hash === invite.deviceHash) return { ok: true, setCookie: null };
  return { ok: false };
}

async function resolveFormLink(token) {
  if (!token || typeof token !== 'string') return { ok: false };
  if (await auth.isValidFormToken(token)) return { ok: true, invite: null };
  const invite = await getInviteByToken(token);
  if (!invite || invite.revokedAt) return { ok: false };
  if (new Date(invite.expiresAt).getTime() <= Date.now()) return { ok: false };
  return { ok: true, invite };
}

async function buildDetail(row) {
  const markets = await listMarkets();
  const { allocation, enabledIds, investAmount, fromSaved, contextHash, disabledSubIds, overrides } = resolvePortfolio(row, markets);
  const aiStale = Boolean(row.aiAnalysis && row.aiContextHash && row.aiContextHash !== contextHash);
  const history = (await listHistory(row.id)).map((h) => ({ ...h, atFa: formatDateTimeFa(h.at) }));
  return {
    submission: {
      id: row.id,
      ref: row.ref,
      createdAt: row.createdAt,
      createdAtFa: formatDateTimeFa(row.createdAt),
      name: row.name,
      assessment: row.assessment,
      consentAt: row.consentAt,
      consentAtFa: formatDateTimeFa(row.consentAt),
      investAmount: row.investAmount,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      inviteLabel: row.inviteLabel,
      locked: row.locked,
      reportEmailedAt: row.reportEmailedAt,
      reportEmailedAtFa: row.reportEmailedAt ? formatDateTimeFa(row.reportEmailedAt) : null,
    },
    markets,
    portfolio: allocation,
    state: {
      investAmount,
      enabledMarketIds: enabledIds,
      disabledSubIds,
      overrides,
      fromSaved,
    },
    ai: row.aiAnalysis,
    aiStatus: row.aiStatus,
    aiError: row.aiError,
    aiUpdatedAt: row.aiUpdatedAt,
    aiUpdatedAtFa: row.aiUpdatedAt ? formatDateTimeFa(row.aiUpdatedAt) : null,
    aiStale,
    llm: llmInfo(),
    email: emailInfo(),
    advisorName: process.env.ADVISOR_NAME || '',
    brand: BRAND,
    history,
    retest: retestInfo(row.createdAt),
  };
}

const round1 = (v) => Math.round(v * 10) / 10;

function validatePortfolioPatch(body, row, markets) {
  const errors = [];
  const current = resolvePortfolio(row, markets);
  let investAmount = current.investAmount;
  let enabledMarketIds = [...current.enabledIds];
  let disabledSubIds = [...current.disabledSubIds];
  let overrides = { ...current.overrides };

  if (body.investAmount !== undefined) {
    const amt = toInt(body.investAmount);
    if (!Number.isFinite(amt) || amt < 1000 || amt > MAX_AMOUNT) errors.push('مبلغ سرمایه‌گذاری معتبر نیست.');
    else investAmount = amt;
  }
  if (body.enabledMarketIds !== undefined) {
    if (!Array.isArray(body.enabledMarketIds)) {
      errors.push('فهرست بازارهای فعال معتبر نیست.');
    } else {
      const valid = new Set(markets.map((m) => m.id));
      const ids = [...new Set(body.enabledMarketIds.map(String).filter((id) => valid.has(id)))];
      if (ids.length === 0) errors.push('حداقل یک بازار باید فعال باشد.');
      else enabledMarketIds = ids;
    }
  }
  if (body.disabledSubIds !== undefined) {
    if (!Array.isArray(body.disabledSubIds)) {
      errors.push('فهرست زیربخش‌های غیرفعال معتبر نیست.');
    } else {
      disabledSubIds = [...new Set(body.disabledSubIds.map(String).filter((id) => isValidSubId(id)))];
    }
  }
  if (body.overrides !== undefined) {
    if (body.overrides === null || typeof body.overrides !== 'object' || Array.isArray(body.overrides)) {
      errors.push('درصدهای دستی معتبر نیست.');
    } else {
      const valid = new Set(markets.map((m) => m.id));
      const next = {};
      let sum = 0;
      let bad = false;
      for (const [id, raw] of Object.entries(body.overrides)) {
        const n = Number(raw);
        if (!valid.has(id) || !Number.isFinite(n) || n < 0 || n > 100) { bad = true; break; }
        next[id] = round1(n);
        sum += next[id];
      }
      if (bad) errors.push('درصد دستی برای هر بازار باید عددی بین ۰ تا ۱۰۰ باشد.');
      else if (sum > 100.5) errors.push('مجموع درصدهای دستی نمی‌تواند از ۱۰۰٪ بیشتر باشد.');
      else overrides = next;
    }
  }
  if (errors.length) return { ok: false, errors };

  // Drop overrides of markets that are not enabled any more.
  for (const id of Object.keys(overrides)) {
    if (!enabledMarketIds.includes(id)) delete overrides[id];
  }
  return { ok: true, state: { investAmount, enabledMarketIds, disabledSubIds, overrides } };
}

function validateMarketInput(body) {
  const errors = [];
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 40) errors.push('نام بازار باید بین ۲ تا ۴۰ کاراکتر باشد.');
  const riskLevel = toInt(body.riskLevel);
  if (!(riskLevel >= 1 && riskLevel <= 10)) errors.push('سطح ریسک بازار باید عددی بین ۱ تا ۱۰ باشد.');
  const maxWeight = toInt(body.maxWeight);
  if (!(maxWeight >= 1 && maxWeight <= 40)) errors.push('سقف تخصیص بازار باید بین ۱ تا ۴۰ درصد باشد.');
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 240) : '';
  if (errors.length) return { ok: false, errors };
  return { ok: true, data: { name, riskLevel, maxWeight, description } };
}

const INVITE_HOUR_OPTIONS = [1, 4, 12];

function validateInviteInput(body) {
  const label = typeof body.label === 'string' ? body.label.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
  const hours = body.expiresHours === undefined ? 4 : toInt(body.expiresHours);
  if (!INVITE_HOUR_OPTIONS.includes(hours)) {
    return { ok: false, error: 'مدت اعتبار لینک باید ۱، ۴ یا ۱۲ ساعت باشد.' };
  }
  return { ok: true, data: { label: label || 'سرمایه‌گذار', expiresHours: hours } };
}

function simplePage(title, bodyHtml, statusNote = '') {
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${title} | ${BRAND}</title><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/app.css"></head><body class="center-page"><main class="card narrow center-text"><img src="/assets/brand-logo" alt="${BRAND}" class="brand-logo center-logo"><h1 class="title">${title}</h1>${bodyHtml}${statusNote}</main></body></html>`;
}

function invalidLinkPage() {
  return simplePage('لینک نامعتبر است', '<p class="muted">این لینک پرسش‌نامه فعال نیست، منقضی شده یا توسط مشاور بازنشانی شده است. لطفاً لینک جدید را از مشاور خود بگیرید.</p>');
}

function usedDevicePage() {
  return simplePage('این لینک قبلاً روی دستگاه دیگری باز شده است', '<p class="muted">هر لینک فقط روی همان دستگاهی کار می‌کند که برای اولین بار آن را باز کرده است. اگر لینک را برای فرد دیگری فرستاده‌اید، برای دریافت لینک جدید با مشاور خود تماس بگیرید.</p>');
}

function consentPage(token) {
  const text = 'این لینک صرفا برای بررسی اطلاعات و میزان ریسک سنجی شما میباشد و جواب آن فقط برای مشاور شما قابل مشاهده خواهد بود ارسال لینک برای افراد دیگر غیر قانونی میباشد و در صورت انجام پنل شما از دسترس خارج میشود مسئولیت ارسال لینک به افراد دیگر به عهده کاربر میباشد';
  return `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>هشدار و شرایط استفاده | ${BRAND}</title><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/app.css"></head><body class="center-page"><main class="card narrow"><img src="/assets/brand-logo" alt="${BRAND}" class="brand-logo center-logo"><h1 class="title">هشدار و شرایط استفاده</h1><p class="muted" style="line-height:2;text-align:justify">${text}</p><div style="margin-top:18px"><a class="btn btn-primary btn-block" href="${FORM_PATH}/${token}?agree=1">موافق هستم و ادامه می‌دهم</a></div><p class="hint" style="margin-top:12px">با زدن دکمه بالا، قوانین بالا را می‌پذیرید و سپس فرم برای شما باز می‌شود.</p></main></body></html>`;
}

function hasFormConsent(req, token) {
  const raw = cookieValue(req, CONSENT_COOKIE);
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) return false;
  return raw === sha256hex(token);
}

function maintenancePage() {
  return simplePage('سامانه موقتاً غیرفعال است', '<p class="muted">پنل سرمایه‌گذار در حال حاضر توسط مدیر بسته شده است. لطفاً بعداً دوباره تلاش کنید.</p>');
}

function newSubmissionRef() {
  return `PA-${randomBytes(3).toString('hex').toUpperCase()}`;
}

function csvCell(value) {
  const s = String(value ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function buildCsv() {
  const header = [
    'کد پیگیری', 'تاریخ ثبت', 'نام', 'تلفن', 'ایمیل', 'شغل', 'سن', 'کل سرمایه (تومان)',
    'مبلغ سرمایه‌گذاری (تومان)', 'افق', 'هدف', 'سقف تحمل ضرر (%)', 'نمره ظرفیت مالی',
    'نمره گریبل-لیتون (۱-۱۰)', 'نمره DOSPERT (۱-۱۰)', 'نمره روان‌شناختی ترکیبی', 'نمره نهایی ریسک',
    'سطح ریسک', 'وضعیت تحلیل', 'لینک دعوت', 'قفل‌شده',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const s of await listSubmissionSummaries()) {
    const row = await getSubmission(s.id);
    if (!row) continue;
    const a = row.assessment || {};
    const s1 = a.stage1 || {};
    const s2 = a.stage2 || {};
    const gl = s2.gl || s2;
    const dospert = s2.dospert || {};
    lines.push([
      row.ref,
      formatDateTimeFa(row.createdAt),
      row.name,
      row.contactPhone || '',
      row.contactEmail || '',
      a.inputs?.jobLabel || row.job,
      a.age ?? '',
      row.totalCapital,
      s.investAmount,
      a.inputs?.horizonLabel || row.horizon,
      a.inputs?.goalLabel || row.goal,
      row.maxLoss,
      s1.score ?? '',
      gl.normalized ?? '',
      dospert.normalized ?? '',
      s2.normalized ?? '',
      row.riskScore,
      a.band?.label || s.bandLabel || '',
      row.aiStatus,
      row.inviteLabel || '',
      row.locked ? 'بله' : 'خیر',
    ].map(csvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------------------
// Optional scientific-literature lookup (OpenAlex, free, no API key)
// ---------------------------------------------------------------------------
const LIT_TTL_MS = 24 * 60 * 60 * 1000;

async function lookupLiterature(query) {
  const q = String(query || '')
    .replace(/[^\p{L}\p{N}\s\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'financial risk tolerance assessment';
  const cacheKey = `lit_cache:${q.toLowerCase()}`;
  const cached = await getSetting(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.at && Date.now() - parsed.at < LIT_TTL_MS) {
        return { ok: true, query: q, cached: true, results: parsed.results || [] };
      }
    } catch { /* ignore broken cache */ }
  }
  try {
    const params = new URLSearchParams({
      search: q,
      filter: 'from_publication_date:2021-01-01,type:article',
      sort: 'relevance_score:desc',
      'per-page': '8',
    });
    const res = await fetch(`https://api.openalex.org/works?${params.toString()}`, {
      headers: { 'User-Agent': `${BRAND}-PortfolioAssistant/1.0 (academic literature lookup)` },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return { ok: false, query: q, error: `سرویس منابع علمی خطا داد (HTTP ${res.status}).` };
    const data = await res.json();
    const results = (Array.isArray(data?.results) ? data.results : []).map((w) => ({
      title: w.display_name || w.title || '',
      year: w.publication_year || null,
      journal: w.primary_location?.source?.display_name || '',
      authors: (w.authorships || []).slice(0, 3).map((x) => x.author?.display_name).filter(Boolean).join('، '),
      citedBy: w.cited_by_count ?? 0,
      doi: w.doi || null,
      url: w.doi || w.primary_location?.landing_page_url || w.id || null,
    })).filter((x) => x.title);
    await setSetting(cacheKey, JSON.stringify({ at: Date.now(), results }));
    return { ok: true, query: q, cached: false, results };
  } catch (err) {
    return { ok: false, query: q, error: `ارتباط با سرویس منابع علمی برقرار نشد: ${String(err?.message || err).slice(0, 160)}` };
  }
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------
async function handle(req) {
  const url = new URL(req.url);
  const pathname = url.pathname;
  const method = req.method;

  // CSRF: state-changing API requests must come from the same origin.
  if (pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method) && !sameOrigin(req, url)) {
    return json({ error: 'درخواست از مبدأ نامعتبر رد شد.' }, 403);
  }

  // ---------- Static assets ----------
  if (method === 'GET' && pathname === '/favicon.ico') {
    return (await serveFile(path.join(PUBLIC_DIR, 'favicon.svg'))) || new Response(null, { status: 204 });
  }
  if (method === 'GET' && pathname === '/assets/brand-logo') {
    const custom = customLogoFile();
    const file = custom || path.join(PUBLIC_DIR, 'logo.jpg');
    const ext = path.extname(file).toLowerCase();
    const fileObj = Bun.file(file);
    if (!(await fileObj.exists())) return new Response('Not found', { status: 404 });
    return new Response(fileObj, { headers: { 'Content-Type': MIME[ext] || 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (method === 'GET' && pathname.startsWith('/assets/')) {
    const name = pathname.slice('/assets/'.length);
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) return new Response('Not found', { status: 404 });
    return (await serveFile(path.join(PUBLIC_DIR, name))) || new Response('Not found', { status: 404 });
  }
  if (method === 'GET' && pathname.startsWith('/core/')) {
    const name = pathname.slice('/core/'.length);
    if (!/^[a-zA-Z]+\.js$/.test(name)) return new Response('Not found', { status: 404 });
    return (await serveFile(path.join(CORE_DIR, name))) || new Response('Not found', { status: 404 });
  }
  if (method === 'GET' && (pathname === '/' || pathname === '/admin' || pathname === '/admin/')) {
    if (pathname === '/') return new Response(null, { status: 302, headers: { Location: '/admin' } });
    return (await serveHtml(path.join(PUBLIC_DIR, 'admin.html'))) || new Response('Admin panel is missing', { status: 500 });
  }

  // ---------- Investor form page ----------
  // Old short links (/f/<token>) redirect to the descriptive path.
  const legacyFormPage = pathname.match(/^\/f\/([^/]+)\/?$/);
  if (method === 'GET' && legacyFormPage) {
    return new Response(null, { status: 302, headers: { Location: `${FORM_PATH}/${legacyFormPage[1]}` } });
  }
  const formPage = pathname.match(new RegExp(`^${FORM_PATH}/([^/]+)/?$`));
  if (method === 'GET' && formPage) {
    const token = formPage[1];
    if (!(await siteEnabled())) {
      return new Response(maintenancePage(), { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS } });
    }
    const link = await resolveFormLink(token);
    if (!link.ok) {
      return new Response(invalidLinkPage(), { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS } });
    }
    if (url.searchParams.get('agree') === '1') {
      return new Response(null, { status: 302, headers: { Location: `${FORM_PATH}/${token}`, 'Set-Cookie': `${CONSENT_COOKIE}=${sha256hex(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600` } });
    }
    if (!hasFormConsent(req, token)) {
      return new Response(consentPage(token), { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS } });
    }
    let setCookie = null;
    if (link.invite) {
      const dev = await checkInviteDevice(req, link.invite);
      if (!dev.ok) {
        return new Response(usedDevicePage(), { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS } });
      }
      setCookie = dev.setCookie;
    }
    const page = await serveHtml(path.join(PUBLIC_DIR, 'form.html'));
    if (!page) return new Response('Form is missing', { status: 500 });
    if (setCookie) {
      const headers = new Headers(page.headers);
      headers.append('Set-Cookie', setCookie);
      return new Response(page.body, { status: page.status, headers });
    }
    return page;
  }

  // ---------- Public form API ----------
  const formApi = pathname.match(/^\/api\/form\/([^/]+)(\/submit)?$/);
  if (formApi) {
    const token = formApi[1];
    const isSubmit = Boolean(formApi[2]);
    if (!(await siteEnabled())) return json({ error: 'سامانه موقتاً غیرفعال است.' }, 503);
    const link = await resolveFormLink(token);
    if (!link.ok) return json({ error: 'لینک نامعتبر یا منقضی شده است.' }, 404);
    if (!hasFormConsent(req, token)) {
      return json({ error: 'ابتدا تأیید قوانین استفاده را در صفحه اول انجام دهید.' }, 403);
    }
    if (link.invite) {
      const dev = await checkInviteDevice(req, link.invite);
      if (!dev.ok) return json({ error: 'این لینک قبلاً روی دستگاه دیگری باز شده است و فقط روی همان دستگاه قابل استفاده است.' }, 403);
    }
    if (!isSubmit && method === 'GET') {
      return json({
        ok: true,
        advisorName: process.env.ADVISOR_NAME || '',
        brand: BRAND,
        testVersion: TEST_VERSION,
        tests: { gl: GL_VERSION, dospert: DOSPERT_VERSION, arab: ARAB_VERSION },
      });
    }
    if (isSubmit && method === 'POST') {
      const ip = clientIp(req);
      if (!submitAllowed(ip)) return json({ error: 'تعداد ارسال‌ها بیش از حد مجاز است؛ لطفاً بعداً تلاش کنید.' }, 429);
      const body = await readJson(req);
      if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);

      // Honeypot: silently accept bots without storing anything.
      if (typeof body.website === 'string' && body.website.trim() !== '') {
        return json({ ok: true, ref: 'PA-000000', riskScore: 5, bandLabel: 'متعادل', bandDescription: '' });
      }

      const validation = validateSubmission(body);
      if (!validation.ok) return json({ error: 'لطفاً خطاهای فرم را برطرف کنید.', errors: validation.errors }, 400);

      const now = new Date();
      const assessment = computeRiskAssessment(validation.data, { now });
      const ref = newSubmissionRef();
      const id = await insertSubmission({
        ref,
        createdAt: now.toISOString(),
        ...validation.data,
        assessment,
        testVersion: assessment.testVersion,
        riskScore: assessment.riskScore,
        consent: true,
        consentAt: now.toISOString(),
        inviteId: link.invite?.id ?? null,
        inviteLabel: link.invite?.label || '',
      });
      if (link.invite) await touchInvite(link.invite.id);

      const row = await getSubmission(id);
      enqueueAnalysis(id);
      void notifyTelegram({ row, assessment });

      // The investor sees only personal info and the psychology test result (percent).
      const st1 = assessment.stage1 || {};
      const st2 = assessment.stage2 || {};
      const pct = (n) => Math.max(0, Math.min(100, Math.round((Number(n) || 0) * 10)));
      const glN = st2.gl?.normalized ?? st2.normalized ?? 1;
      const dosN = st2.dospert?.normalized ?? 1;
      const arabN = st2.arab?.normalized ?? 1;
      const combN = st2.normalized ?? 1;
      return json({
        ok: true,
        ref,
        riskScore: assessment.riskScore,
        bandLabel: assessment.band.label,
        bandDescription: assessment.band.description,
        personal: {
          name: validation.data.name,
          phone: validation.data.contactPhone,
          email: validation.data.contactEmail || '',
          job: assessment.inputs?.jobLabel || '',
          age: assessment.age ?? validation.data.age ?? '',
          investAmount: validation.data.investAmount,
        },
        psych: {
          glPercent: pct(glN),
          dospertPercent: pct(dosN),
          arabPercent: pct(arabN),
          combinedPercent: pct(combN),
          riskPercent: Math.max(1, Math.min(100, Math.round((Number(assessment.riskScore) || 1) * 10))),
          capacityPercent: pct(st1.score ?? 1),
          riskScore: assessment.riskScore,
          bandLabel: assessment.band.label,
          bandDescription: assessment.band.description,
        },
      });
    }
    return json({ error: 'Method not allowed' }, 405);
  }

  // ---------- Admin auth ----------
  if (pathname === '/api/admin/session' && method === 'GET') {
         return json({ authenticated: await isAdmin(req), advisorName: process.env.ADVISOR_NAME || '', brand: BRAND });
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    const body = await readJson(req);
    if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
    const result = await auth.attemptLogin(clientIp(req), body.password);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ ok: true }, 200, { 'Set-Cookie': await auth.buildSessionCookie(req) });
  }

  if (pathname === '/api/admin/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': auth.buildLogoutCookie(req) });
  }

  // ---------- Password recovery (forgot password) ----------
  if (pathname === '/api/admin/forgot-password' && method === 'POST') {
    if (!resetRequestAllowed(clientIp(req))) {
      return json({ error: 'تعداد درخواست‌های بازیابی بیش از حد مجاز است؛ یک ساعت دیگر دوباره امتحان کنید.' }, 429);
    }
    const body = await readJson(req);
    if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const generic = { ok: true, message: 'اگر این نشانی با ایمیل بازیابی مطابقت داشته باشد، لینک تغییر رمز برای آن فرستاده می‌شود. لینک تا ۳۰ دقیقه اعتبار دارد و فقط یک بار قابل استفاده است.' };
    const recovery = await auth.recoveryEmail();
    if (!recovery || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email !== recovery) {
      return json(generic);
    }
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + RESET_TTL_MS).toISOString();
    await createPasswordReset({ tokenHash: auth.hashResetToken(token), expiresAt });
    const resetUrl = `${await publicBase(url)}/admin?reset=${token}`;
    const text = [
      'سلام،',
      '',
      'برای تغییر رمز عبور پنل مدیریت Mrcapitali روی لینک زیر بزنید:',
      resetUrl,
      '',
      'این لینک تا ۳۰ دقیقه اعتبار دارد و فقط یک بار قابل استفاده است.',
      'اگر شما این درخواست را نداده‌اید، این ایمیل را نادیده بگیرید؛ رمز فعلی شما تغییر نمی‌کند.',
    ].join('\n');
    let delivery = 'console';
    if (emailInfo().configured) {
      const sent = await sendMail({
        to: recovery,
        subject: 'بازیابی رمز عبور پنل مدیریت — Mrcapitali',
        text,
      });
      if (sent.ok) delivery = 'email';
      else console.error('Password recovery email failed:', sent.error);
    }
    if (delivery !== 'email') {
      // Email service is not configured (or failed): keep the link on the server machine only.
      saveRecoveryLinkLocally(resetUrl);
    }
    return json({ ...generic, delivery });
  }

  if (pathname === '/api/admin/reset-password' && method === 'POST') {
    const body = await readJson(req);
    if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return json({ error: 'لینک بازیابی نامعتبر یا منقضی شده است.' }, 400);
    }
    const record = await findPasswordReset(auth.hashResetToken(token));
    if (!record || record.used_at || new Date(record.expires_at).getTime() <= Date.now()) {
      return json({ error: 'لینک بازیابی نامعتبر یا منقضی شده است. دوباره درخواست بازیابی بدهید.' }, 400);
    }
    const result = await auth.resetPassword(body.newPassword);
    if (!result.ok) return json({ error: result.error }, 400);
    await consumePasswordReset(record.id);
    await clearPasswordResets();
    return json({ ok: true, message: 'رمز عبور تغییر کرد. اکنون می‌توانید با رمز جدید وارد شوید.' }, 200, { 'Set-Cookie': await auth.buildSessionCookie(req) });
  }

  // ---------- Admin API (auth required) ----------
  if (pathname.startsWith('/api/admin/')) {
    if (!adminApiAllowed(clientIp(req))) return json({ error: 'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید.' }, 429);
    if (!(await isAdmin(req))) return json({ error: 'ابتدا وارد پنل مدیریت شوید.' }, 401);

    // ----- password change -----
    if (pathname === '/api/admin/password' && method === 'POST') {
      const body = await readJson(req);
      if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
      const result = await auth.changePassword(body.currentPassword, body.newPassword);
      if (!result.ok) return json({ error: result.error }, result.status || 400);
      return json({ ok: true, message: 'رمز عبور تغییر کرد و نشست‌های قبلی بسته شدند.' }, 200, { 'Set-Cookie': await auth.buildSessionCookie(req) });
    }

    if (pathname === '/api/admin/overview' && method === 'GET') {
      const markets = await listMarkets();
      const submissions = (await listSubmissionSummaries()).map((s) => {
        const retest = retestInfo(s.createdAt);
        return { ...s, retestOverdue: retest.overdue, retestDueSoon: retest.dueSoon, retestDueAtFa: retest.dueAtFa };
      });
      const today = toJalali(new Date());
      const todayCount = submissions.filter((s) => {
        const j = toJalali(new Date(s.createdAt));
        return j.jy === today.jy && j.jm === today.jm && j.jd === today.jd;
      }).length;
      const avgRisk = submissions.length
        ? Math.round((submissions.reduce((s, x) => s + x.riskScore, 0) / submissions.length) * 10) / 10
        : null;
      const formToken = await auth.getFormToken();
      return json({
        submissions,
        markets,
        invites: await Promise.all((await listInvites()).map((inv) => inviteLink(url, inv))),
        stats: {
          total: submissions.length,
          avgRisk,
          pendingAi: submissions.filter((s) => s.aiStatus === 'pending').length,
          todayCount,
          retestDue: submissions.filter((s) => s.retestOverdue || s.retestDueSoon).length,
        },
        formLink: await formLinkFor(url, formToken),
        siteEnabled: await siteEnabled(),
        logoUrl: await logoUrl(),
        aiConfigured: isLlmConfigured(),
        llm: llmInfo(),
        email: emailInfo(),
        recoveryEmail: await auth.recoveryEmail(),
        advisorName: process.env.ADVISOR_NAME || '',
        brand: BRAND,
      });
    }

    if (pathname === '/api/admin/site-toggle' && method === 'POST') {
      const body = await readJson(req);
      if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
      const enabled = body.enabled === true || body.enabled === 'true';
      await setSetting('site_enabled', enabled ? '1' : '0');
      return json({
        ok: true,
        siteEnabled: enabled,
        message: enabled ? 'پنل سرمایه‌گذار روشن شد.' : 'پنل سرمایه‌گذار خاموش شد و تا روشن کردن دوباره در دسترس نیست.',
      });
    }

    if (pathname === '/api/admin/logo' && method === 'POST') {
      const body = await readJson(req);
      if (!body || typeof body.dataUrl !== 'string') return json({ error: 'فایل لوگو ارسال نشد.' }, 400);
      const m = body.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      if (!m) return json({ error: 'فرمت لوگو باید PNG، JPG یا WEBP باشد.' }, 400);
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
      let buf;
      try { buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64'); } catch { buf = null; }
      if (!buf || buf.length < 100) return json({ error: 'فایل لوگو معتبر نیست.' }, 400);
      if (buf.length > 2 * 1024 * 1024) return json({ error: 'حجم لوگو باید حداکثر ۲ مگابایت باشد.' }, 400);
      try {
        mkdirSync(BRAND_DIR, { recursive: true });
        for (const f of readdirSync(BRAND_DIR)) {
          if (/^logo\./i.test(f)) { try { unlinkSync(path.join(BRAND_DIR, f)); } catch { /* ignore */ } }
        }
        writeFileSync(path.join(BRAND_DIR, `logo.${ext}`), buf);
        await setSetting('logo_updated_at', String(Date.now()));
      } catch (err) {
        return json({ error: `ذخیره لوگو انجام نشد: ${String(err?.message || err).slice(0, 120)}` }, 500);
      }
      return json({ ok: true, logoUrl: await logoUrl(), message: 'لوگو تغییر کرد و در همه صفحه‌ها اعمال شد.' });
    }

    if (pathname === '/api/admin/logo' && method === 'DELETE') {
      try {
        if (existsSync(BRAND_DIR)) {
          for (const f of readdirSync(BRAND_DIR)) {
            if (/^logo\./i.test(f)) { try { unlinkSync(path.join(BRAND_DIR, f)); } catch { /* ignore */ } }
          }
        }
      } catch { /* ignore */ }
      await deleteSetting('logo_updated_at');
      return json({ ok: true, logoUrl: await logoUrl(), message: 'لوگوی پیش‌فرض بازگردانده شد.' });
    }

    if (pathname === '/api/admin/recovery-email' && method === 'POST') {
      const body = await readJson(req);
      if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
      const valid = await auth.verifyPassword(body.currentPassword);
      if (!valid) return json({ error: 'رمز عبور فعلی نادرست است.' }, 401);
      const result = await auth.setRecoveryEmail(body.email);
      if (!result.ok) return json({ error: result.error }, 400);
      return json({ ok: true, recoveryEmail: result.email, message: 'ایمیل بازیابی ذخیره شد.' });
    }

    if (pathname === '/api/admin/form-link/rotate' && method === 'POST') {
      const token = await auth.getFormToken(true);
      return json({ ok: true, formLink: await formLinkFor(url, token) });
    }

    // ----- per-investor expiring invite links -----
    if (pathname === '/api/admin/invites' && method === 'GET') {
      return json({ invites: await Promise.all((await listInvites()).map((inv) => inviteLink(url, inv))) });
    }
    if (pathname === '/api/admin/invites' && method === 'POST') {
      const body = await readJson(req);
      if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
      const v = validateInviteInput(body);
      if (!v.ok) return json({ error: v.error }, 400);
      const token = randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + v.data.expiresHours * 60 * 60 * 1000).toISOString();
      const invite = await createInvite({ token, label: v.data.label, expiresAt });
      return json({ ok: true, invite: await inviteLink(url, invite), invites: await Promise.all((await listInvites()).map((inv) => inviteLink(url, inv))) });
    }
    const inviteApi = pathname.match(/^\/api\/admin\/invites\/(\d+)$/);
    if (inviteApi && method === 'DELETE') {
      const id = Number(inviteApi[1]);
      const ok = await revokeInvite(id);
      if (!ok) return json({ error: 'لینک پیدا نشد یا قبلاً لغو شده است.' }, 404);
      return json({ ok: true, invites: await Promise.all((await listInvites()).map((inv) => inviteLink(url, inv))) });
    }

    // ----- CSV export -----
    if (pathname === '/api/admin/export.csv' && method === 'GET') {
      const csv = await buildCsv();
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="mrcapitali-investors.csv"',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      });
    }

    // ----- scientific literature lookup -----
    if (pathname === '/api/admin/literature' && method === 'GET') {
      const result = await lookupLiterature(url.searchParams.get('q') || '');
      if (!result.ok) return json({ error: result.error, query: result.query }, 502);
      return json(result);
    }

    // ----- markets -----
    if (pathname === '/api/admin/markets' && method === 'POST') {
      const body = await readJson(req);
      if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
      const v = validateMarketInput(body);
      if (!v.ok) return json({ error: v.errors[0], errors: v.errors }, 400);
      if (await countCustomMarkets() >= 20) return json({ error: 'حداکثر ۲۰ بازار سفارشی قابل تعریف است.' }, 400);
      const id = `custom_${randomBytes(4).toString('hex')}`;
      await addCustomMarket({ id, ...v.data });
      return json({ ok: true, markets: await listMarkets() });
    }

    const marketApi = pathname.match(/^\/api\/admin\/markets\/([a-zA-Z0-9_]+)$/);
    if (marketApi) {
      const id = marketApi[1];
      const market = await getMarket(id);
      if (!market) return json({ error: 'بازار پیدا نشد.' }, 404);
      if (market.kind !== 'custom') return json({ error: 'بازارهای پایه قابل ویرایش یا حذف نیستند.' }, 400);
      if (method === 'PATCH') {
        const body = await readJson(req);
        if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
        const v = validateMarketInput({ ...market, ...body });
        if (!v.ok) return json({ error: v.errors[0], errors: v.errors }, 400);
        await updateCustomMarket(id, v.data);
        return json({ ok: true, markets: await listMarkets() });
      }
      if (method === 'DELETE') {
        await deleteCustomMarket(id);
        return json({ ok: true, markets: await listMarkets() });
      }
    }

    // ----- submission AI regenerate -----
    const aiApi = pathname.match(/^\/api\/admin\/submissions\/(\d+)\/ai$/);
    if (aiApi && method === 'POST') {
      const id = Number(aiApi[1]);
      const row = await getSubmission(id);
      if (!row) return json({ error: 'درخواست پیدا نشد.' }, 404);
      const body = (await readJson(req)) || {};
      const markets = await listMarkets();
      if (body.investAmount !== undefined || body.enabledMarketIds !== undefined || body.disabledSubIds !== undefined || body.overrides !== undefined) {
        if (row.locked) return json({ error: 'این گزارش قفل شده است؛ برای تغییر تنظیمات سبد ابتدا قفل را باز کنید.' }, 403);
        const v = validatePortfolioPatch(body, row, markets);
        if (!v.ok) return json({ error: v.errors[0], errors: v.errors }, 400);
        await updatePortfolioState(id, v.state);
        await addHistory(id, {
          type: 'portfolio',
          summary: `تنظیم سبد هم‌زمان با تولید مجدد تحلیل تغییر کرد (مبلغ: ${v.state.investAmount.toLocaleString('en-US')} تومان).`,
          data: v.state,
        });
      }
      await runAnalysisForSubmission(id);
      const updated = await getSubmission(id);
      return json({ ok: true, detail: await buildDetail(updated) });
    }

    // ----- submission lock -----
    const lockApi = pathname.match(/^\/api\/admin\/submissions\/(\d+)\/lock$/);
    if (lockApi && method === 'POST') {
      const id = Number(lockApi[1]);
      const row = await getSubmission(id);
      if (!row) return json({ error: 'درخواست پیدا نشد.' }, 404);
      const body = (await readJson(req)) || {};
      const locked = body.locked === true || body.locked === 'true';
      if (locked !== row.locked) {
        await setSubmissionLocked(id, locked);
        await addHistory(id, {
          type: 'lock',
          summary: locked ? 'گزارش و تنظیمات سبد توسط مشاور قفل شد (نسخه نهایی).' : 'قفل گزارش توسط مشاور باز شد.',
        });
      }
      return json({ ok: true, detail: await buildDetail(await getSubmission(id)) });
    }

    // ----- email report -----
    const emailApi = pathname.match(/^\/api\/admin\/submissions\/(\d+)\/email$/);
    if (emailApi && method === 'POST') {
      const id = Number(emailApi[1]);
      const row = await getSubmission(id);
      if (!row) return json({ error: 'درخواست پیدا نشد.' }, 404);
      if (!emailInfo().configured) {
        return json({
          error: 'سرویس ایمیل خودکار تنظیم نشده است. کلید EMAIL_API_KEY و فرستنده EMAIL_FROM را در .env تنظیم کنید یا از دکمه «ایمیل» در برنامه ایمیل خودتان استفاده کنید.',
          configured: false,
        }, 400);
      }
      const body = (await readJson(req)) || {};
      const to = typeof body.to === 'string' && body.to.trim() ? body.to.trim().toLowerCase() : row.contactEmail;
      if (!to) return json({ error: 'نشانی ایمیل سرمایه‌گذار ثبت نشده است.' }, 400);
      const detail = await buildDetail(row);
      const result = await sendReportEmail({
        to,
        subject: `گزارش ریسک‌سنجی و پیشنهاد سبد — ${BRAND} (${row.ref})`,
        text: buildReportText(detail),
      });
      if (!result.ok) return json({ error: result.error || 'ارسال ایمیل انجام نشد.' }, result.configured === false ? 400 : 502);
      await markReportEmailed(id);
      await addHistory(id, { type: 'email', summary: `گزارش کامل به نشانی ${to} ایمیل شد.` });
      return json({ ok: true, detail: await buildDetail(await getSubmission(id)) });
    }

    // ----- submission detail / update / delete -----
    const subApi = pathname.match(/^\/api\/admin\/submissions\/(\d+)$/);
    if (subApi) {
      const id = Number(subApi[1]);
      const row = await getSubmission(id);
      if (!row) return json({ error: 'درخواست پیدا نشد.' }, 404);

      if (method === 'GET') return json({ detail: await buildDetail(row) });

      if (method === 'PATCH') {
        if (row.locked) return json({ error: 'این گزارش قفل شده است؛ برای تغییر تنظیمات سبد ابتدا قفل را باز کنید.' }, 403);
        const body = await readJson(req);
        if (!body) return json({ error: 'درخواست نامعتبر است.' }, 400);
        const v = validatePortfolioPatch(body, row, await listMarkets());
        if (!v.ok) return json({ error: v.errors[0], errors: v.errors }, 400);
        const before = resolvePortfolio(row, await listMarkets());
        await updatePortfolioState(id, v.state);
        const parts = [];
        if (v.state.investAmount !== before.investAmount) {
          parts.push(`مبلغ: ${before.investAmount.toLocaleString('en-US')} ← ${v.state.investAmount.toLocaleString('en-US')} تومان`);
        }
        const marketList = await listMarkets();
        const marketName = (mid) => marketList.find((m) => m.id === mid)?.name || mid;
        const beforeIds = [...before.enabledIds].sort().join(',');
        const afterIds = [...v.state.enabledMarketIds].sort().join(',');
        if (beforeIds !== afterIds) {
          parts.push(`بازارهای فعال: ${v.state.enabledMarketIds.map(marketName).join('، ')}`);
        }
        if (JSON.stringify([...before.disabledSubIds].sort()) !== JSON.stringify([...v.state.disabledSubIds].sort())) {
          parts.push(`زیربخش‌های غیرفعال: ${v.state.disabledSubIds.length ? v.state.disabledSubIds.map(subLabel).join('، ') : 'هیچ'}`);
        }
        if (JSON.stringify(before.overrides) !== JSON.stringify(v.state.overrides)) {
          const entries = Object.entries(v.state.overrides);
          parts.push(entries.length ? `درصدهای دستی: ${entries.map(([k, val]) => `${marketName(k)} ${val}٪`).join('، ')}` : 'درصدهای دستی حذف شد');
        }
        await addHistory(id, {
          type: 'portfolio',
          summary: parts.length ? `تنظیمات سبد ذخیره شد — ${parts.join(' | ')}` : 'تنظیمات سبد ذخیره شد (بدون تغییر).',
          data: { before: { investAmount: before.investAmount, enabledIds: before.enabledIds, disabledSubIds: before.disabledSubIds, overrides: before.overrides }, after: v.state },
        });
        return json({ ok: true, detail: await buildDetail(await getSubmission(id)) });
      }

      if (method === 'DELETE') {
        if (row.locked) return json({ error: 'این گزارش قفل شده است؛ برای حذف ابتدا قفل را باز کنید.' }, 403);
        await deleteSubmission(id);
        return json({ ok: true });
      }
    }

    return json({ error: 'Not found' }, 404);
  }

  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
const server = Bun.serve({
  port: PORT,
  hostname: HOST,
  maxRequestBodySize: 64 * 1024,
  async fetch(req) {
    let res;
    try {
      res = await handle(req);
    } catch (err) {
      console.error('Unhandled error:', err);
      res = json({ error: 'خطای داخلی سرور رخ داد.' }, 500);
    }
    // Attach hardening headers to every response.
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    if (isHttps(req) && !headers.has('Strict-Transport-Security')) {
      headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },
});
serverRef = server;

const formToken = await auth.getFormToken();
console.log('────────────────────────────────────────────────────────');
console.log(`  ${BRAND} — دستیار مدیریت دارایی (مدیریت پرتفولیو)`);
console.log(`  پنل مدیریت:  http://${DISPLAY_HOST}:${PORT}/admin`);
console.log(`  لینک فرم سرمایه‌گذار: http://${DISPLAY_HOST}:${PORT}${FORM_PATH}/${formToken}`);
if (generatedPassword) {
  console.log('────────────────────────────────────────────────────────');
  console.log('  رمز عبور پنل مدیریت (در فایل .env ذخیره شد):');
  console.log(`  ADMIN_PASSWORD=${generatedPassword}`);
}
console.log('────────────────────────────────────────────────────────');
console.log(isLlmConfigured()
  ? `  هوش مصنوعی فعال است (${llmInfo().model}).`
  : '  کلید هوش مصنوعی تنظیم نشده است؛ تحلیل‌ها با موتور قوانین تولید می‌شوند (برای فعال‌سازی LLM_API_KEY و LLM_MODEL را در .env تنظیم کنید).');
console.log(emailInfo().configured
  ? '  ارسال ایمیل گزارش فعال است.'
  : '  سرویس ایمیل تنظیم نشده است؛ ارسال گزارش با ایمیل خود مشاور (mailto) انجام می‌شود.');

// Resume pending analyses after restart.
setTimeout(async () => {
  for (const id of await pendingAiIds()) enqueueAnalysis(id);
}, 100);
