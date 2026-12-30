// Admin panel logic: login, inbox, two-section report, editable portfolio, markets, form link.

import { GL_QUESTIONS, DOSPERT_QUESTIONS, ARAB_QUESTIONS } from '/core/riskTest.js';
import { computeAllocation, computeProposals } from '/core/allocation.js';
import { IRAN_REGIMES, PRING_STAGES } from '/core/cycle.js';
import {
  formatToman, formatPercent, formatDecimal, parseAmountInput, groupDigits, toFaDigits,
} from '/core/format.js';
import { formatDateTimeFa } from '/core/jalaali.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const state = {
  overview: null,
  detail: null,
  local: null,
  view: 'inbox',
  detailId: null,
  editingMarketId: null,
  pollTimer: null,
  detailPollTimer: null,
  busy: false,
};

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Escape + convert ASCII digits to Persian digits. */
function fa(value) {
  return esc(toFaDigits(String(value ?? '')));
}

function paragraphs(text) {
  const safe = esc(text || '').replace(/\r\n/g, '\n').trim();
  if (!safe) return '<p class="muted">—</p>';
  return safe.split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

let toastTimer = null;
function toast(message, type = '') {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast ${type}`.trim();
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function bandKeyForScore(score) {
  if (score <= 2) return 'very_low';
  if (score <= 4) return 'low';
  if (score <= 6) return 'moderate';
  if (score <= 8) return 'growth';
  return 'aggressive';
}

function aiBadge(status) {
  switch (status) {
    case 'done': return '<span class="badge badge-ok">تحلیل هوش مصنوعی آماده</span>';
    case 'pending': return '<span class="badge badge-warn">در حال تحلیل…</span>';
    case 'failed': return '<span class="badge badge-danger">خطا در اتصال AI</span>';
    case 'rules': return '<span class="badge badge-neutral">تحلیل موتور قوانین</span>';
    default: return `<span class="badge badge-neutral">${esc(status || '—')}</span>`;
  }
}

// ---------------------------------------------------------------------------
// auth / boot
// ---------------------------------------------------------------------------
function showLogin() {
  $('#app-view').classList.add('hidden');
  $('#reset-view').classList.add('hidden');
  $('#login-view').classList.remove('hidden');
  $('#login-form').classList.remove('hidden');
  $('#forgot-form').classList.add('hidden');
  const pw = $('#login-password');
  if (pw) { pw.value = ''; pw.focus(); }
}

function showForgot() {
  $('#login-form').classList.add('hidden');
  $('#forgot-form').classList.remove('hidden');
  $('#forgot-msg').classList.add('hidden');
  const input = $('#forgot-email');
  if (input && !input.value) input.value = state.overview?.recoveryEmail || '';
  if (input) input.focus();
}

function showReset(token) {
  $('#app-view').classList.add('hidden');
  $('#login-view').classList.add('hidden');
  $('#reset-view').classList.remove('hidden');
  $('#reset-error').classList.add('hidden');
  $('#reset-success').classList.add('hidden');
  $('#reset-pw-new').value = '';
  $('#reset-pw-confirm').value = '';
  $('#reset-form').dataset.token = token;
}

function clearResetParam() {
  if (location.search.includes('reset=')) {
    history.replaceState(null, '', location.pathname + location.hash);
  }
}

async function enterApp() {
  $('#login-view').classList.add('hidden');
  $('#reset-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  await loadOverview();
  syncInvestorLink();
  await route();
}

function syncInvestorLink() {
  const a = $('#investor-panel-link');
  if (a && state.overview?.formLink) a.href = state.overview.formLink;
}

async function boot() {
  const resetToken = new URLSearchParams(location.search).get('reset');
  try {
    const res = await fetch('/api/admin/session');
    const data = await res.json();
    if (data.authenticated) {
      clearResetParam();
      await enterApp();
    } else if (resetToken) {
      showReset(resetToken);
    } else {
      showLogin();
    }
  } catch {
    if (resetToken) showReset(resetToken);
    else showLogin();
  }
}

$('#forgot-link').addEventListener('click', () => {
  const err = $('#login-error');
  err.classList.add('hidden');
  showForgot();
});

$('#forgot-back').addEventListener('click', () => showLogin());

$('#forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msgEl = $('#forgot-msg');
  const btn = $('#forgot-btn');
  const email = $('#forgot-email').value.trim();
  msgEl.classList.add('hidden');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    msgEl.textContent = 'نشانی ایمیل بازیابی را درست وارد کنید.';
    msgEl.className = 'alert alert-danger';
    msgEl.classList.remove('hidden');
    return;
  }
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> در حال ارسال…';
  try {
    const res = await fetch('/api/admin/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      msgEl.textContent = data.error || 'درخواست بازیابی انجام نشد.';
      msgEl.className = 'alert alert-danger';
      msgEl.classList.remove('hidden');
      return;
    }
    let msg = data.message || 'اگر این ایمیل با ایمیل بازیابی مطابقت داشته باشد، لینک تغییر رمز فرستاده می‌شود.';
    if (data.delivery === 'email') msg += ' لینک به ایمیل شما فرستاده شد.';
    else if (data.delivery === 'console') msg += ' سرویس ایمیل خودکار تنظیم نشده است؛ لینک روی کامپیوتر سرور در فایل data/recovery-link.txt ذخیره شد.';
    msgEl.textContent = msg;
    msgEl.className = 'alert alert-info';
    msgEl.classList.remove('hidden');
  } catch {
    msgEl.textContent = 'ارتباط با سرور برقرار نشد.';
    msgEl.className = 'alert alert-danger';
    msgEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'ارسال لینک بازیابی';
  }
});

$('#reset-back').addEventListener('click', () => {
  clearResetParam();
  showLogin();
  const err = $('#login-error');
  err.textContent = 'لینک بازیابی لغو شد. با رمز فعلی وارد شوید.';
  err.className = 'alert alert-info';
  err.classList.remove('hidden');
});

$('#reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#reset-error');
  const okEl = $('#reset-success');
  const btn = $('#reset-btn');
  const token = e.target.dataset.token || '';
  const newPassword = $('#reset-pw-new').value;
  const confirm = $('#reset-pw-confirm').value;
  const fail = (msg) => {
    errEl.textContent = msg;
    errEl.classList.remove('hidden');
    okEl.classList.add('hidden');
  };
  errEl.classList.add('hidden');
  okEl.classList.add('hidden');
  if (newPassword.length < 10) return fail('رمز عبور جدید باید حداقل ۱۰ کاراکتر باشد.');
  if (!/[A-Za-zآ-ی]/.test(newPassword) || !/[0-9۰-۹]/.test(newPassword)) return fail('رمز عبور جدید باید هم حرف و هم عدد داشته باشد.');
  if (newPassword !== confirm) return fail('تکرار رمز عبور جدید مطابقت ندارد.');
  btn.disabled = true;
  try {
    const res = await fetch('/api/admin/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return fail(data.error || 'تغییر رمز انجام نشد.');
    okEl.textContent = data.message || 'رمز عبور تغییر کرد.';
    okEl.classList.remove('hidden');
    clearResetParam();
    setTimeout(() => {
      showLogin();
      const info = $('#login-error');
      info.textContent = 'رمز عبور تغییر کرد. با رمز جدید وارد شوید.';
      info.className = 'alert alert-info';
      info.classList.remove('hidden');
    }, 1200);
  } catch {
    fail('ارتباط با سرور برقرار نشد.');
  } finally {
    btn.disabled = false;
  }
});

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errorEl = $('#login-error');
  const btn = $('#login-btn');
  const password = $('#login-password').value;
  if (!password) {
    errorEl.textContent = 'رمز عبور را وارد کنید.';
    errorEl.classList.remove('hidden');
    return;
  }
  errorEl.classList.add('hidden');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> در حال ورود…';
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      errorEl.textContent = data.error || 'ورود انجام نشد.';
      errorEl.classList.remove('hidden');
      return;
    }
    await enterApp();
  } catch {
    errorEl.textContent = 'ارتباط با سرور برقرار نشد.';
    errorEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'ورود به پنل';
  }
});

$('#logout-btn').addEventListener('click', async () => {
  try { await fetch('/api/admin/logout', { method: 'POST' }); } catch { /* ignore */ }
  state.overview = null;
  state.detail = null;
  clearTimeout(state.pollTimer);
  clearTimeout(state.detailPollTimer);
  showLogin();
});

$('#refresh-inbox').addEventListener('click', () => loadOverview());

// ---------------------------------------------------------------------------
// routing
// ---------------------------------------------------------------------------
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [view, id] = raw.split('/');
  if (view === 'detail' && id && /^\d+$/.test(id)) return { view: 'detail', id: Number(id) };
  if (['inbox', 'markets', 'link', 'methods', 'settings'].includes(view)) return { view, id: null };
  return { view: 'inbox', id: null };
}

async function route() {
  if (!state.overview) return;
  const { view, id } = parseHash();
  state.view = view;
  for (const name of ['inbox', 'detail', 'markets', 'link', 'methods', 'settings']) {
    $(`#view-${name}`).classList.toggle('hidden', name !== view);
  }
  $$('.nav-tab').forEach((tab) => {
    const active = tab.dataset.route === view || (view === 'detail' && tab.dataset.route === 'inbox');
    tab.classList.toggle('active', active);
  });
  clearTimeout(state.pollTimer);
  clearTimeout(state.detailPollTimer);

  if (view === 'inbox') {
    await loadOverview();
  } else if (view === 'detail') {
    await openDetail(id);
  } else if (view === 'markets') {
    renderMarkets();
  } else if (view === 'link') {
    renderLink();
  } else if (view === 'settings') {
    renderSettings();
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', () => { void route(); });

$('#nav-tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.nav-tab');
  if (!tab) return;
  location.hash = `#/${tab.dataset.route}`;
});

// ---------------------------------------------------------------------------
// overview
// ---------------------------------------------------------------------------
async function loadOverview() {
  if (!state.overview) {
    $('#inbox-content').innerHTML = '<div class="card center-text muted">در حال بارگذاری…</div>';
  }
  try {
    const res = await fetch('/api/admin/overview');
    if (res.status === 401) { showLogin(); return; }
    const data = await res.json();
    state.overview = data;
    updateNavBadge();
    if (state.view === 'inbox') renderInbox();
    else if (state.view === 'markets') renderMarkets();
    else if (state.view === 'link') renderLink();
    else if (state.view === 'settings') renderSettings();
    schedulePoll();
  } catch {
    if (state.view === 'inbox') {
      $('#inbox-content').innerHTML = '<div class="alert alert-danger">بارگذاری اطلاعات انجام نشد. دوباره تلاش کنید.</div>';
    }
  }
}

function updateNavBadge() {
  const ov = state.overview;
  const badge = $('#nav-badge');
  if (!badge || !ov) return;
  if (ov.stats.pendingAi > 0) {
    badge.textContent = toFaDigits(ov.stats.pendingAi);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

function schedulePoll() {
  clearTimeout(state.pollTimer);
  const ov = state.overview;
  if (ov && ov.stats.pendingAi > 0 && state.view === 'inbox') {
    state.pollTimer = setTimeout(() => {
      if (state.view === 'inbox') void loadOverview();
    }, 8000);
  }
}

// ---------------------------------------------------------------------------
// inbox
// ---------------------------------------------------------------------------
function renderInbox() {
  const ov = state.overview;
  if (!ov) return;
  const el = $('#inbox-content');
  const stats = ov.stats;

  const statsHtml = `
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">کل درخواست‌ها</div><div class="stat-value">${toFaDigits(stats.total)}</div></div>
      <div class="stat-card"><div class="stat-label">میانگین نمره ریسک</div><div class="stat-value">${stats.avgRisk ? formatDecimal(stats.avgRisk, 1) : '—'} <small>از ۱۰</small></div></div>
      <div class="stat-card"><div class="stat-label">در انتظار تحلیل</div><div class="stat-value">${toFaDigits(stats.pendingAi)}</div></div>
      <div class="stat-card"><div class="stat-label">درخواست‌های امروز</div><div class="stat-value">${toFaDigits(stats.todayCount)}</div></div>
      <div class="stat-card"><div class="stat-label">بازبینی تست (نزدیک/سررسید)</div><div class="stat-value">${toFaDigits(stats.retestDue || 0)}</div></div>
    </div>`;

  if (!ov.submissions.length) {
    el.innerHTML = `${statsHtml}
      <div class="table-card">
        <div class="empty-state">
          <div class="emoji">📭</div>
          <h3>هنوز درخواستی ثبت نشده است</h3>
          <p>لینک فرم محرمانه را برای سرمایه‌گذاران علاقمند ارسال کنید. با هر ثبت، درخواست به صورت خودکار همین‌جا نمایش داده می‌شود.</p>
          <a class="btn btn-primary" href="#/link">مشاهده و کپی لینک فرم</a>
        </div>
      </div>`;
    return;
  }

  const rows = ov.submissions.map((s) => {
    const key = s.bandKey || bandKeyForScore(s.riskScore);
    return `
      <a class="inbox-row" href="#/detail/${s.id}">
        <span class="inbox-avatar">${esc((s.name || '؟').trim().charAt(0))}</span>
        <span>
          <span class="inbox-name">${esc(s.name)}</span>
          <span class="inbox-sub" style="display:block">${esc(s.ref)} • ${esc(s.horizonLabel || '')}${s.inviteLabel ? ` • ${esc(s.inviteLabel)}` : ''}${s.locked ? ' • 🔒 قفل‌شده' : ''}</span>
          <span class="inbox-sub only-mobile">${formatToman(s.investAmount)} • ${aiBadge(s.aiStatus)}${s.retestOverdue ? ' • ⚠ بازبینی تست سررسید شده' : s.retestDueSoon ? ' • ⏰ بازبینی تست نزدیک است' : ''}</span>
          ${s.retestOverdue || s.retestDueSoon ? `<span class="retest-chip ${s.retestOverdue ? 'overdue' : ''}">${s.retestOverdue ? '⚠ بازبینی تست سررسید شده' : '⏰ بازبینی تست نزدیک است'}</span>` : ''}
        </span>
        <span><span class="risk-badge band-${esc(key)}"><b>${toFaDigits(s.riskScore)}</b>/۱۰ ${esc(s.bandLabel)}</span></span>
        <span class="inbox-amount hide-sm">${formatToman(s.investAmount)}</span>
        <span class="inbox-sub hide-md">${esc(formatDateTimeFa(s.createdAt))}</span>
        <span class="hide-sm">${aiBadge(s.aiStatus)}</span>
        <span class="inbox-chevron">‹</span>
        <button type="button" class="inbox-trash" title="حذف اطلاعات" onclick="event.preventDefault(); event.stopPropagation(); deleteSubmission(${s.id})">🗑</button>
      </a>`;
  }).join('');

  el.innerHTML = `${statsHtml}
    <div class="table-card">
      <div class="inbox-row head">
        <span></span>
        <span>سرمایه‌گذار</span>
        <span>نمره ریسک</span>
        <span class="hide-sm">مبلغ سرمایه‌گذاری</span>
        <span class="hide-md">تاریخ ثبت</span>
        <span class="hide-sm">وضعیت تحلیل</span>
        <span></span>
      </div>
      ${rows}
    </div>`;
}

async function deleteSubmission(id) {
  if (!confirm('آیا از حذف کامل اطلاعات این سرمایه‌گذار مطمئن هستید؟ این عمل قابل بازگشت نیست.')) return;
  try {
    const res = await fetch('/api/admin/submissions/' + id, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast(data.error || 'حذف انجام نشد.', 'error'); return; }
    toast('اطلاعات سرمایه‌گذار حذف شد.', 'success');
    await loadOverview();
  } catch {
    toast('ارتباط با سرور برقرار نشد.', 'error');
  }
}

// ---------------------------------------------------------------------------
// link view
// ---------------------------------------------------------------------------
function renderLink() {
  const ov = state.overview;
  if (!ov) return;
  const invites = ov.invites || [];
  const statusLabel = { active: 'فعال', expired: 'منقضی', revoked: 'لغو‌شده' };
  const inviteRows = invites.length
    ? invites.map((inv) => `
      <div class="invite-row ${inv.status}">
        <div class="invite-meta">
          <b>${esc(inv.label)}</b>
          <span class="badge ${inv.status === 'active' ? 'badge-ok' : inv.status === 'expired' ? 'badge-warn' : 'badge-neutral'}">${statusLabel[inv.status] || inv.status}</span>
          <span class="muted small">انقضا: ${esc(inv.expiresAtFa)}${inv.lastUsedAtFa ? ` • آخرین استفاده: ${esc(inv.lastUsedAtFa)}` : ''}${inv.bound ? ' • قفل‌شده روی دستگاه اولین بازدیدکننده' : ' • هنوز روی هیچ دستگاهی باز نشده'}</span>
        </div>
        <input class="input invite-input ltr" readonly value="${esc(inv.link)}" aria-label="لینک ${esc(inv.label)}">
        <div class="invite-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="copy-invite-link" data-id="${inv.id}">کپی</button>
          ${inv.status === 'active' ? `<button type="button" class="btn btn-danger btn-sm" data-action="revoke-invite" data-id="${inv.id}" data-label="${esc(inv.label)}">لغو لینک</button>` : ''}
        </div>
      </div>`).join('')
    : '<p class="muted small">هنوز لینک اختصاصی ساخته نشده است. لینک اصلی بالا برای همه فعال است.</p>';

  $('#link-content').innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <p style="margin-top:0">این لینک اصلی و غیرقابل حدس است. هر سرمایه‌گذار علاقمند می‌تواند با باز کردن آن، فرم اطلاعات فردی و سه تست ریسک را به صورت محرمانه پر کند. نیازی به نام کاربری یا رمز عبور برای سرمایه‌گذار نیست.</p>
      <div class="link-box">
        <input class="input" id="form-link-input" readonly value="${esc(ov.formLink)}" aria-label="لینک اصلی فرم سرمایه‌گذار">
        <button type="button" class="btn btn-primary" data-action="copy-link">کپی لینک</button>
      </div>
      <div class="alert alert-info">
        <strong>آنچه سرمایه‌گذار بعد از ثبت می‌بیند:</strong> فقط بخش «اطلاعات فردی» و «نتیجه تست روان‌شناختی به درصد». گزارش کامل فرم، جزئیات مالی، تحلیل هوش مصنوعی و پیشنهاد سبد فقط در همین پنل برای شما نمایش داده می‌شود.
      </div>
      <ul class="info-list">
        <li>فرم در چهار مرحله است: «اطلاعات فردی و مالی»، «تست روان‌شناختی گریبل-لیتون (۱۳ گویه)»، «تست رفتاری DOSPERT (۶ گویه)» و «ارزیابی عمیق ARAB (۱۲ گویه سناریومحور)».</li>
        <li>در انتهای فرم، سرمایه‌گذار باید متن تایید و مسئولیت‌پذیری را علامت بزند؛ بدون آن فرم ثبت نمی‌شود.</li>
        <li>با کلیک روی لینک، قبل از ورود به فرم، صفحه هشدار و شرایط استفاده نمایش داده می‌شود و پس از زدن «موافق هستم و ادامه می‌دهم» فرم باز می‌شود.</li>
        <li>لینک‌های اختصاصی فقط روی یک دستگاه کار می‌کنند: اولین دستگاهی که لینک را باز کند به آن قفل می‌شود و روی دستگاه دیگر باز نمی‌شود. اگر مدیر خودش لینک اختصاصی را باز کند، همان مرورگر به عنوان دستگاه اول قفل می‌شود.</li>
        <li>لینک اصلی را فقط با افراد علاقمند به اشتراک بگذارید. با «ساخت لینک جدید»، لینک اصلی قبلی غیرفعال می‌شود.</li>
        <li>برای دریافت درخواست‌ها از اینترنت، برنامه را روی سرور یا دامنه دارای HTTPS با نشانی عمومی اجرا کنید و مقدار <code>ADMIN_PUBLIC_URL</code> را در <code>.env</code> تنظیم کنید.</li>
      </ul>
      <div style="margin-top:16px">
        <button type="button" class="btn btn-danger btn-sm" data-action="rotate-link">ساخت لینک اصلی جدید (غیرفعال شدن لینک فعلی)</button>
      </div>
    </div>
    <div class="card">
      <div class="sub-title" style="margin-top:0">لینک‌های اختصاصی و زمان‌دار سرمایه‌گذاران</div>
      <form id="invite-form" class="invite-form" novalidate>
        <div class="field">
          <label class="label" for="invite-label">نام یا برچسب سرمایه‌گذار</label>
          <input class="input" id="invite-label" maxlength="60" placeholder="مثلاً: علی رضایی">
        </div>
        <div class="field">
          <label class="label" for="invite-hours">مدت اعتبار</label>
          <select class="input" id="invite-hours">
            <option value="1">۱ ساعت</option>
            <option value="4" selected>۴ ساعت</option>
            <option value="12">۱۲ ساعت</option>
          </select>
        </div>
        <div class="field">
          <button type="submit" class="btn btn-primary">ساخت لینک اختصاصی</button>
        </div>
      </form>
      <p class="hint" style="margin-bottom:10px">لینک اختصاصی فقط تا پایان مدت اعتبار (۱، ۴ یا ۱۲ ساعت) کار می‌کند، فقط روی اولین دستگاهی که آن را باز کند قابل استفاده است، در گزارش ثبت می‌شود که سرمایه‌گذار از کدام لینک آمده و هر زمان بخواهید قابل لغو است.</p>
      <div class="invite-list">${inviteRows}</div>
    </div>`;
}

$('#view-link').addEventListener('submit', async (e) => {
  const form = e.target;
  if (!form || form.id !== 'invite-form') return;
  e.preventDefault();
  const label = $('#invite-label')?.value.trim() || '';
  const expiresHours = Number($('#invite-hours')?.value) || 4;
  try {
    const res = await fetch('/api/admin/invites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, expiresHours }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast(data.error || 'ساخت لینک انجام نشد.', 'error'); return; }
    state.overview.invites = data.invites;
    renderLink();
    toast('لینک اختصاصی ساخته شد.', 'success');
  } catch {
    toast('ارتباط با سرور برقرار نشد.', 'error');
  }
});

// ---------------------------------------------------------------------------
// markets view
// ---------------------------------------------------------------------------
function renderMarkets() {
  const ov = state.overview;
  if (!ov) return;
  const markets = ov.markets || [];
  const editing = markets.find((m) => m.id === state.editingMarketId && m.kind === 'custom') || null;
  const selectedRisk = editing ? editing.riskLevel : 5;

  const rows = markets.map((m) => {
    const isCustom = m.kind === 'custom';
    return `
      <div class="market-admin-row">
        <span class="ma-name">${esc(m.name)}</span>
        <span class="tag ${isCustom ? 'custom' : ''}">${isCustom ? 'بازار سفارشی' : 'بازار پایه'}</span>
        <span class="market-risk">ریسک ${toFaDigits(m.riskLevel)} از ۱۰</span>
        ${isCustom ? `<span class="market-risk">سقف ${toFaDigits(m.maxWeight)}٪</span>` : ''}
        ${isCustom ? `<span class="ma-actions">
            <button type="button" class="btn btn-ghost btn-sm" data-action="edit-market" data-id="${esc(m.id)}">ویرایش</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-market" data-id="${esc(m.id)}" data-name="${esc(m.name)}">حذف</button>
          </span>` : ''}
        <span class="ma-desc">${fa(m.description || '')}</span>
      </div>`;
  }).join('');

  $('#markets-content').innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="sub-title" style="margin-top:0">${editing ? `ویرایش بازار «${esc(editing.name)}»` : 'افزودن بازار جدید'}</div>
      <form id="market-form" class="form-grid" novalidate>
        <div class="field">
          <label class="label" for="m-name">نام بازار</label>
          <input class="input" id="m-name" maxlength="40" placeholder="مثلاً: طلا و سکه" value="${esc(editing?.name || '')}">
        </div>
        <div class="field">
          <label class="label" for="m-risk">سطح ریسک (۱ تا ۱۰)</label>
          <select class="input" id="m-risk">
            ${Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${selectedRisk === n ? 'selected' : ''}>${toFaDigits(n)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label class="label" for="m-max">سقف تخصیص (٪)</label>
          <input class="input ltr" type="number" id="m-max" min="1" max="40" step="1" value="${editing ? editing.maxWeight : 10}">
        </div>
        <div class="field">
          <label class="label" for="m-desc">توضیح (اختیاری)</label>
          <input class="input" id="m-desc" maxlength="240" value="${esc(editing?.description || '')}" placeholder="توضیح کوتاه برای گزارش">
        </div>
        <div class="field">
          <button type="submit" class="btn btn-primary">${editing ? 'ذخیره تغییرات' : 'افزودن بازار'}</button>
          ${editing ? '<button type="button" class="btn btn-ghost btn-sm" data-action="cancel-edit-market" style="margin-top:6px">انصراف</button>' : ''}
        </div>
      </form>
      <p class="hint" style="margin-top:10px">سطح ریسک بازار (۱ = کم‌ریسک تا ۱۰ = پرریسک) مبنای تناسب آن با نمره ریسک سرمایه‌گذار است: هرچه سطح ریسک بازار به نمره ریسک سرمایه‌گذار نزدیک‌تر باشد، سهم بیشتری (تا سقف تعیین‌شده) دریافت می‌کند. بازار جدید برای درخواست‌های جدید به صورت پیش‌فرض در دسترس است و در درخواست‌های قدیمی‌تر که تنظیماتشان ذخیره شده، باید از داخل گزارش فعال شود.</p>
    </div>
    <div class="card">
      <div class="sub-title" style="margin-top:0">بازارهای تعریف‌شده (${toFaDigits(markets.length)})</div>
      <div class="market-admin-list">${rows}</div>
    </div>`;
}

$('#view-markets').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  if (!form || form.id !== 'market-form') return;
  const name = $('#m-name').value.trim().replace(/\s+/g, ' ');
  const riskLevel = Number($('#m-risk').value);
  const maxWeight = Number($('#m-max').value);
  const description = $('#m-desc').value.trim();

  if (name.length < 2) { toast('نام بازار باید حداقل ۲ کاراکتر باشد.', 'error'); return; }
  if (!(riskLevel >= 1 && riskLevel <= 10)) { toast('سطح ریسک باید بین ۱ تا ۱۰ باشد.', 'error'); return; }
  if (!(maxWeight >= 1 && maxWeight <= 40)) { toast('سقف تخصیص باید بین ۱ تا ۴۰ درصد باشد.', 'error'); return; }

  const editingId = state.editingMarketId;
  try {
    const res = await fetch(editingId ? `/api/admin/markets/${editingId}` : '/api/admin/markets', {
      method: editingId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, riskLevel, maxWeight, description }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast(data.error || 'ثبت بازار انجام نشد.', 'error'); return; }
    state.overview.markets = data.markets;
    state.editingMarketId = null;
    renderMarkets();
    toast(editingId ? 'بازار ویرایش شد.' : 'بازار جدید اضافه شد.', 'success');
  } catch {
    toast('ارتباط با سرور برقرار نشد.', 'error');
  }
});

// ---------------------------------------------------------------------------
// detail view
// ---------------------------------------------------------------------------
async function openDetail(id, { silent = false } = {}) {
  state.detailId = id;
  clearTimeout(state.detailPollTimer);
  if (!silent) $('#view-detail').innerHTML = '<div class="card center-text muted">در حال بارگذاری گزارش…</div>';
  try {
    const res = await fetch(`/api/admin/submissions/${id}`);
    if (res.status === 401) { showLogin(); return; }
    if (!res.ok) {
      $('#view-detail').innerHTML = '<div class="card"><div class="alert alert-danger">این درخواست پیدا نشد یا حذف شده است.</div><a class="btn btn-ghost" href="#/inbox">بازگشت به درخواست‌ها</a></div>';
      return;
    }
    const data = await res.json();
    const y = window.scrollY;
    state.detail = data.detail;
    initLocal();
    renderDetailView();
    window.scrollTo(0, silent ? y : 0);
    if (state.detail.aiStatus === 'pending' && !state.local.dirty) {
      state.detailPollTimer = setTimeout(() => {
        if (state.view === 'detail' && state.detailId === id && state.local && !state.local.dirty) {
          void openDetail(id, { silent: true });
        }
      }, 6000);
    }
  } catch {
    if (!silent) $('#view-detail').innerHTML = '<div class="card"><div class="alert alert-danger">بارگذاری گزارش انجام نشد.</div></div>';
  }
}

function initLocal() {
  const d = state.detail;
  state.local = {
    investAmount: d.state.investAmount,
    enabledIds: new Set(d.state.enabledMarketIds),
    disabledSubs: new Set(d.state.disabledSubIds || []),
    overrides: { ...(d.state.overrides || {}) },
    cycle: { iranRegime: 'neutral', pringStage: 3 },
    iranOnly: false,
    dirty: false,
  };
}

function localAllocation() {
  const d = state.detail;
  const a = d.submission.assessment;
  return computeAllocation({
    riskScore: a.riskScore,
    horizon: a.inputs.horizon,
    maxLoss: a.inputs.maxLoss,
    investAmount: state.local.investAmount,
    markets: d.markets,
    enabledIds: [...state.local.enabledIds],
    disabledSubIds: [...state.local.disabledSubs],
    overrides: state.local.overrides,
  });
}

function meterRow(label, value, percent, numHtml) {
  const w = Math.max(0, Math.min(100, percent));
  return `
    <div class="meter-row">
      <span class="meter-label">${esc(label)}</span>
      <span class="meter-value">${esc(value)}</span>
      <span class="meter-track"><span class="meter-fill" style="width:${w}%"></span></span>
      <span class="meter-num">${numHtml}</span>
    </div>`;
}

function renderAiSection(ai, status, error) {
  if (!ai) {
    if (status === 'pending') {
      return '<div class="ai-empty">تحلیل هوش مصنوعی در حال تولید است… این گزارش به صورت خودکار بروزرسانی می‌شود.</div>';
    }
    return '<div class="ai-empty">هنوز تحلیلی ثبت نشده است. دکمه «تولید مجدد تحلیل» را بزنید.</div>';
  }

  const notes = [
    status === 'failed'
      ? `<div class="alert alert-warn"><strong>اتصال به سرویس هوش مصنوعی برقرار نشد.</strong> تحلیل زیر با موتور قوانین داخلی از همان داده‌ها تولید شده است. برای تلاش دوباره، دکمه «تولید مجدد تحلیل» را بزنید.<br><span class="small">جزئیات خطا: ${esc(error || 'نامشخص')}</span></div>`
      : '',
    ai.source === 'rules' && status !== 'failed'
      ? '<div class="alert alert-info"><strong>کلید هوش مصنوعی تنظیم نشده است.</strong> تحلیل زیر با موتور قوانین داخلی از همان داده‌ها تولید شده است. برای فعال‌سازی تحلیل تخصصی هوش مصنوعی، مقادیر <code>LLM_API_KEY</code> و <code>LLM_MODEL</code> را در فایل <code>.env</code> تنظیم کنید.</div>'
      : '',
  ].join('');

  const list = (items, ordered = false) => {
    const arr = Array.isArray(items) ? items.filter(Boolean) : [];
    if (!arr.length) return '<p class="muted">موردی ثبت نشده است.</p>';
    const tag = ordered ? 'ol' : 'ul';
    return `<${tag} class="ai-list">${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</${tag}>`;
  };

  const allocationNotes = (Array.isArray(ai.allocation_notes) ? ai.allocation_notes : [])
    .filter((n) => n && n.note)
    .map((n) => `<div class="alloc-note"><b>${esc(n.market || '')}</b><span>${esc(n.note)}</span></div>`)
    .join('');

  return `
    ${notes}
    <div class="ai-block">
      <h4>تحلیل روان‌شناختی و مالی ریسک‌پذیری</h4>
      ${paragraphs(ai.risk_analysis)}
    </div>
    <div class="ai-grid">
      <div class="ai-block">
        <h4>ویژگی‌های کلیدی ریسک سرمایه‌گذار</h4>
        ${list(ai.risk_traits)}
      </div>
      <div class="ai-block">
        <h4>نکات رفتاری و هشدارهای تحلیل</h4>
        ${list(ai.behavioral_flags)}
      </div>
    </div>
    <div class="ai-grid">
      <div class="ai-block">
        <h4>توصیه‌های عملی</h4>
        ${list(ai.recommendations, true)}
      </div>
      <div class="ai-block">
        <h4>هشدارهای اجرایی</h4>
        ${list(ai.warnings)}
      </div>
    </div>
    <div class="ai-block">
      <h4>تحلیل چینش پیشنهادی سبد</h4>
      ${paragraphs(ai.portfolio_commentary)}
    </div>
    <div class="ai-block">
      <h4>اقدامات پیشنهادی به تفکیک بازار</h4>
      <div class="allocation-notes">${allocationNotes || '<p class="muted">موردی ثبت نشده است.</p>'}</div>
    </div>`;
}

function renderDetailView() {
  const d = state.detail;
  if (!d) return;
  const sub = d.submission;
  const a = sub.assessment;
  const inp = a.inputs;
  const s1 = a.stage1;
  const s2 = a.stage2 || {};
  const gl = s2.gl || s2;
  const dospert = s2.dospert || null;
  const arab = s2.arab || null;
  const c = a.combine;
  const band = a.band;
  const key = band.key || bandKeyForScore(a.riskScore);
  const ai = d.ai;
  const capTrait = (a.traits || []).find((t) => t.key === 'capacity');

  // ---- Section 1 ----
  const traitsHtml = (a.traits || []).map((t) => `
    <div class="trait-card">
      <div class="tc-label">${esc(t.label)}</div>
      <div class="tc-value">${esc(t.value)}</div>
      <div class="tc-text">${esc(t.text)}</div>
    </div>`).join('');

  const factorsHtml = (s1.factors || []).map((f) => meterRow(
    f.label,
    f.value,
    f.score * 10,
    `${formatDecimal(f.score, 1)} <small>/۱۰ • وزن ${formatPercent(f.weight * 100, 0)}</small>`,
  )).join('');

  const meterList = (list) => (list || []).map((dm) => meterRow(
    dm.label,
    `${toFaDigits(dm.earned)} از ${toFaDigits(dm.max)} امتیاز`,
    dm.pct,
    `${formatDecimal(dm.score, 1)} <small>/۱۰</small>`,
  )).join('');
  const domainsHtml = meterList(gl.domains);
  const dospertDomainsHtml = dospert ? meterList(dospert.domains) : '';
  const arabDomainsHtml = arab ? meterList(arab.domains) : '';

  const flagsHtml = (a.flags || []).length
    ? `<div class="sub-title">ناسازگاری‌ها و نکات کلیدی</div><div class="flags">${a.flags.map((f) => `<div class="flag flag-${f.level === 'warn' ? 'warn' : 'info'}"><span>${esc(f.text)}</span></div>`).join('')}</div>`
    : '';

  const rawAnswers = GL_QUESTIONS.map((q) => {
    const detail = (gl.detail || []).find((x) => x.id === q.id);
    const opt = q.options.find((o) => o.key === detail?.answer);
    return `
      <div class="raw-item">
        <div class="rq">${toFaDigits(q.id)}. ${esc(q.text)}</div>
        <div class="ra">پاسخ: ${esc(opt?.text || '—')} <span class="rp">${toFaDigits(detail?.points ?? 0)} از ${toFaDigits(detail?.maxPoints ?? 0)} امتیاز</span></div>
      </div>`;
  }).join('');

  const dospertRawAnswers = dospert ? DOSPERT_QUESTIONS.map((q) => {
    const detail = (dospert.detail || []).find((x) => x.id === q.id);
    const opt = q.options.find((o) => o.key === detail?.answer);
    return `
      <div class="raw-item">
        <div class="rq">${toFaDigits(q.id)}. ${esc(q.text)}</div>
        <div class="ra">پاسخ: ${esc(opt?.text || '—')} <span class="rp">${toFaDigits(detail?.points ?? 0)} از ${toFaDigits(detail?.maxPoints ?? 0)} امتیاز</span></div>
      </div>`;
  }).join('') : '';

  const arabRawAnswers = arab ? ARAB_QUESTIONS.map((q) => {
    const detail = (arab.detail || []).find((x) => x.id === q.id);
    const opt = q.options.find((o) => o.key === detail?.answer);
    return `
      <div class="raw-item">
        <div class="rq">${toFaDigits(q.id)}. ${esc(q.text)}</div>
        <div class="ra">پاسخ: ${esc(opt?.text || '—')} <span class="rp">${toFaDigits(detail?.points ?? 0)} از ${toFaDigits(detail?.maxPoints ?? 0)} امتیاز</span></div>
      </div>`;
  }).join('') : '';

  const section1 = `
    <section class="section">
      <div class="section-head">
        <div class="sh-title">
          <span class="section-num">۱</span>
          <div>
            <h3>میزان ریسک و خصوصیات ریسک</h3>
            <p>ترکیب مرحله اول (ظرفیت مالی) و مرحله دوم (تحمل روان‌شناختی — سه آزمون گریبل-لیتون، DOSPERT و ARAB)</p>
          </div>
        </div>
        <span class="badge badge-info">نسخه آزمون: ${esc(a.testVersion || '—')}</span>
      </div>

      <div class="score-hero band-${esc(key)}">
        <div class="score-ring-sm band-${esc(key)}" style="--deg:${a.riskScore * 36}deg">
          <div class="inner"><b>${toFaDigits(a.riskScore)}</b><small>از ۱۰</small></div>
        </div>
        <div class="score-meta">
          <div class="band-line">
            <span class="band-name">${esc(band.label)}</span>
            <span class="badge badge-neutral">نمره ریسک نهایی</span>
          </div>
          <p>${esc(band.description)}</p>
          <div class="subscores">
            <div class="subscore">
              <div class="ss-label">مرحله ۱ — ظرفیت مالی</div>
              <div class="ss-value">${formatDecimal(s1.score, 1)} <small style="font-size:11px;color:var(--muted);font-weight:600">از ۱۰</small></div>
              <div class="ss-sub">${esc(capTrait?.value || '')}</div>
            </div>
            <div class="subscore">
              <div class="ss-label">مرحله ۲ — آزمون گریبل-لیتون (۱۳ گویه)</div>
              <div class="ss-value">${formatDecimal(gl.normalized, 1)} <small style="font-size:11px;color:var(--muted);font-weight:600">از ۱۰</small></div>
              <div class="ss-sub">${esc(gl.bandLabel)} — نمره خام ${toFaDigits(gl.raw)} از ${toFaDigits(gl.max)}</div>
            </div>
            ${dospert ? `<div class="subscore">
              <div class="ss-label">مرحله ۲ — آزمون DOSPERT (۶ گویه مالی)</div>
              <div class="ss-value">${formatDecimal(dospert.normalized, 1)} <small style="font-size:11px;color:var(--muted);font-weight:600">از ۱۰</small></div>
              <div class="ss-sub">${esc(dospert.bandLabel)} — نمره خام ${toFaDigits(dospert.raw)} از ${toFaDigits(dospert.max)}</div>
            </div>` : ''}
            ${arab ? `<div class="subscore">
              <div class="ss-label">مرحله ۲ — آزمون ARAB (۱۲ گویه سناریومحور)</div>
              <div class="ss-value">${formatDecimal(arab.normalized, 1)} <small style="font-size:11px;color:var(--muted);font-weight:600">از ۱۰</small></div>
              <div class="ss-sub">${esc(arab.bandLabel)} — نمره خام ${toFaDigits(arab.raw)} از ${toFaDigits(arab.max)}</div>
            </div>` : ''}
            <div class="subscore">
              <div class="ss-label">مرحله ۲ — تحمل روان‌شناختی ترکیبی</div>
              <div class="ss-value">${formatDecimal(s2.normalized, 1)} <small style="font-size:11px;color:var(--muted);font-weight:600">از ۱۰</small></div>
              <div class="ss-sub">${esc(s2.compositeRule || '—')}</div>
            </div>
          </div>
          <div class="combo" style="margin-top:8px">روش ترکیب: ${esc(c.rule)}${c.horizonCap !== null ? ` — سقف افق سرمایه‌گذاری: ${toFaDigits(c.horizonCap)} از ۱۰` : ''}${c.cappedByHorizon ? ' (اعمال شد)' : ''}</div>
        </div>
      </div>

      <div class="sub-title">خصوصیات ریسک</div>
      <div class="trait-grid">${traitsHtml}</div>

      <div class="sub-title">عوامل ظرفیت مالی (مرحله ۱)</div>
      <div class="meters">${factorsHtml}</div>

      <div class="sub-title">شاخص‌های آزمون گریبل-لیتون (توصیفی از گویه‌ها)</div>
      <div class="meters">${domainsHtml}</div>

      ${dospertDomainsHtml ? `<div class="sub-title">شاخص‌های آزمون رفتاری DOSPERT (توصیفی از گویه‌ها)</div><div class="meters">${dospertDomainsHtml}</div>` : ''}

      ${arabDomainsHtml ? `<div class="sub-title">شاخص‌های آزمون عمیق ARAB (واکنش به ضرر، افت بازار، اعتماد به نفس و ادراک ریسک)</div><div class="meters">${arabDomainsHtml}</div>` : ''}

      ${flagsHtml}

      <div class="sub-title">اطلاعات فردی و مالی ثبت‌شده</div>
      <div class="kv-grid">
        <div class="kv"><div class="kv-label">شغل</div><div class="kv-value">${esc(inp.jobLabel)}</div></div>
        <div class="kv"><div class="kv-label">تاریخ تولد / سن</div><div class="kv-value">${esc(a.birthLabel)} (${toFaDigits(a.age)} سال)</div></div>
        <div class="kv"><div class="kv-label">میزان کل سرمایه</div><div class="kv-value">${formatToman(inp.totalCapital)}</div></div>
        <div class="kv"><div class="kv-label">مالک مسکن</div><div class="kv-value">${inp.isHomeowner ? 'بله' : 'خیر'}</div></div>
        <div class="kv"><div class="kv-label">مبلغ سرمایه‌گذاری اعلام‌شده</div><div class="kv-value">${formatToman(inp.investAmount)}</div></div>
        <div class="kv"><div class="kv-label">سهم از کل سرمایه</div><div class="kv-value">${formatPercent(inp.investRatioPct, 0)}</div></div>
        <div class="kv"><div class="kv-label">هدف سرمایه‌گذاری</div><div class="kv-value">${esc(inp.goalLabel)}</div></div>
        <div class="kv"><div class="kv-label">افق سرمایه‌گذاری</div><div class="kv-value">${esc(inp.horizonLabel)}</div></div>
        <div class="kv"><div class="kv-label">سقف تحمل ضرر (توقف)</div><div class="kv-value">${formatPercent(inp.maxLoss, 0)}</div></div>
        <div class="kv"><div class="kv-label">شماره تماس</div><div class="kv-value ltr" style="text-align:right">${sub.contactPhone ? esc(sub.contactPhone) : '—'}</div></div>
        <div class="kv"><div class="kv-label">ایمیل</div><div class="kv-value ltr" style="text-align:right">${sub.contactEmail ? esc(sub.contactEmail) : '—'}</div></div>
        <div class="kv"><div class="kv-label">لینک دعوت / منبع ثبت</div><div class="kv-value">${sub.inviteLabel ? esc(sub.inviteLabel) : 'لینک اصلی'}</div></div>
        ${inp.goalDesc ? `<div class="kv wide"><div class="kv-label">توضیح هدف سرمایه‌گذاری</div><div class="kv-value">${esc(inp.goalDesc)}</div></div>` : ''}
        <div class="kv wide"><div class="kv-label">تایید و مسئولیت‌پذیری سرمایه‌گذار</div><div class="kv-value">تایید شد در ${esc(sub.consentAtFa)} — «تمام اطلاعات فوق مورد تایید کاربر میباشد…»</div></div>
      </div>

      <div class="sub-title">پاسخ‌های خام فرم و سه تست</div>
      <details class="raw">
        <summary>پاسخ‌های خام ۱۳ گویه آزمون گریبل-لیتون</summary>
        <div class="raw-list">${rawAnswers}</div>
      </details>
      ${dospertRawAnswers ? `<details class="raw" style="margin-top:10px">
        <summary>پاسخ‌های خام ۶ گویه آزمون DOSPERT</summary>
        <div class="raw-list">${dospertRawAnswers}</div>
      </details>` : ''}
      ${arabRawAnswers ? `<details class="raw" style="margin-top:10px">
        <summary>پاسخ‌های خام ۱۲ گویه آزمون ARAB</summary>
        <div class="raw-list">${arabRawAnswers}</div>
      </details>` : ''}
    </section>`;

  // ---- Section 2 ----
  const section2 = `
    <section class="section">
      <div class="section-head">
        <div class="sh-title">
          <span class="section-num">۲</span>
          <div>
            <h3>تحلیل هوش مصنوعی و پیشنهاد چینش سبد</h3>
            <p>تحلیل ریسک‌پذیری توسط هوش مصنوعی تخصصی + پیشنهاد تخصیص دارایی بر اساس بازارهای تأییدشده شما</p>
          </div>
        </div>
        <div class="ai-status-row">
          ${aiBadge(d.aiStatus)}
          ${ai?.model ? `<span class="badge badge-info">${esc(ai.model)}</span>` : ''}
          ${d.aiUpdatedAtFa ? `<span class="muted small">آخرین تحلیل: ${esc(d.aiUpdatedAtFa)}</span>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" data-action="regenerate-ai">تولید مجدد تحلیل</button>
        </div>
      </div>
      <div id="ai-stale-slot"></div>
      ${renderAiSection(ai, d.aiStatus, d.aiError)}
      <div class="sub-title">پیشنهاد چینش سبد (قابل ویرایش توسط مشاور)</div>
      <div id="portfolio-area"></div>
    </section>`;

  const retest = d.retest || {};
  const history = d.history || [];
  const typeLabel = { portfolio: 'سبد', lock: 'قفل', email: 'ایمیل', ai: 'تحلیل' };
  const historyHtml = history.length
    ? `<div class="history-list">${history.map((h) => `
        <div class="history-item">
          <span class="badge badge-neutral">${esc(typeLabel[h.type] || h.type)}</span>
          <span class="history-text">${esc(h.summary)}</span>
          <span class="muted small history-time">${esc(h.atFa)}</span>
        </div>`).join('')}</div>`
    : '<p class="muted small">هنوز تغییری ثبت نشده است. هر ذخیره تنظیمات، قفل یا ارسال ایمیل اینجا ثبت می‌شود.</p>';

  const section3 = `
    <section class="section">
      <div class="section-head">
        <div class="sh-title">
          <span class="section-num">۳</span>
          <div>
            <h3>تاریخچه تغییرات</h3>
            <p>ثبت کامل تغییرات سبد، قفل نسخه و ارسال ایمیل برای پیگیری و پاسخگویی</p>
          </div>
        </div>
      </div>
      ${historyHtml}
    </section>`;

  $('#view-detail').innerHTML = `
    <div class="detail-head">
      <div>
        <button type="button" class="crumb" data-action="back-inbox">→ بازگشت به درخواست‌ها</button>
        <div class="detail-title">
          ${esc(sub.name)}
          <span class="risk-badge band-${esc(key)}"><b>${toFaDigits(a.riskScore)}</b>/۱۰ ${esc(band.label)}</span>
          ${sub.locked ? '<span class="badge badge-warn">🔒 قفل‌شده (نسخه نهایی)</span>' : ''}
          ${retest.overdue ? `<span class="badge badge-danger">⚠ بازبینی تست سررسید شده (${esc(retest.dueAtFa || '')})</span>` : retest.dueSoon ? `<span class="badge badge-info">⏰ بازبینی تست نزدیک است (${esc(retest.dueAtFa || '')})</span>` : ''}
        </div>
        <div class="detail-meta">
          <span>کد پیگیری: ${esc(sub.ref)}</span>
          <span>تاریخ ثبت: ${esc(sub.createdAtFa)}</span>
          <span>${aiBadge(d.aiStatus)}</span>
          ${sub.reportEmailedAtFa ? `<span>ایمیل گزارش: ${esc(sub.reportEmailedAtFa)}</span>` : ''}
        </div>
      </div>
      <div class="detail-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-action="copy-report">کپی گزارش</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="print-report">چاپ / PDF</button>
        <button type="button" class="btn btn-secondary btn-sm" data-action="email-report" data-id="${sub.id}">ایمیل گزارش به سرمایه‌گذار</button>
        <button type="button" class="btn ${sub.locked ? 'btn-secondary' : 'btn-ghost'} btn-sm" data-action="toggle-lock" data-id="${sub.id}" data-locked="${sub.locked ? '1' : '0'}">${sub.locked ? 'باز کردن قفل گزارش' : 'قفل کردن نسخه نهایی'}</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="delete-submission" data-id="${sub.id}" ${sub.locked ? 'disabled title="ابتدا قفل را باز کنید"' : ''}>حذف درخواست</button>
      </div>
    </div>
    ${section1}
    ${section2}
    ${section3}`;

  renderPortfolioArea();
}

function renderMarketBox(m, alloc) {
  const locked = Boolean(state.detail?.submission?.locked);
  const enabled = state.local.enabledIds.has(m.id);
  const item = (alloc.items || []).find((i) => i.id === m.id) || { weight: 0, amount: 0, details: [], notes: [], enabled };
  const weight = enabled ? item.weight : 0;
  const amount = enabled ? item.amount : 0;
  const details = enabled && Array.isArray(item.details) ? item.details : [];

  const detailsHtml = details.length
    ? `<div class="market-subs">${details.map((dd) => {
        const subOn = dd.enabled !== false && !state.local.disabledSubs.has(dd.key);
        return `
        <div class="sub-row ${subOn ? '' : 'off'}">
          <input type="checkbox" class="sub-check" id="sub-${esc(dd.key)}" data-sub-id="${esc(dd.key)}" ${subOn ? 'checked' : ''} ${locked ? 'disabled' : ''}>
          <label for="sub-${esc(dd.key)}" class="sub-name">${esc(dd.label)}</label>
          <span class="sub-figures"><b>${formatPercent(subOn ? dd.weight : 0)}</b> <span class="muted small">${formatToman(subOn ? dd.amount : 0)}</span></span>
          ${dd.note ? `<span class="sub-note">${fa(dd.note)}</span>` : ''}
        </div>`;
      }).join('')}</div>`
    : '';

  const notesHtml = enabled && item.notes && item.notes.length
    ? `<div class="market-note">${item.notes.map((n) => fa(n)).join(' ')}</div>`
    : '';

  const overrideVal = state.local.overrides[m.id];
  const overrideHtml = enabled && !locked
    ? `<div class="override-line">
        <label class="small muted" for="override-${esc(m.id)}">درصد دستی (اختیاری):</label>
        <input class="input ltr override-input" id="override-${esc(m.id)}" data-override-id="${esc(m.id)}" type="number" min="0" max="100" step="0.1" placeholder="خودکار" value="${overrideVal !== undefined ? esc(String(overrideVal)) : ''}">
        <span class="small muted">٪</span>
      </div>`
    : (enabled && overrideVal !== undefined ? `<div class="override-line"><span class="small muted">درصد دستی ثبت‌شده: ${formatPercent(overrideVal)}</span></div>` : '');

  return `
    <div class="market-box ${enabled ? 'enabled' : 'excluded'}">
      <div class="market-head">
        <input type="checkbox" class="market-check" id="market-${esc(m.id)}" data-market-id="${esc(m.id)}" ${enabled ? 'checked' : ''} ${locked ? 'disabled' : ''}>
        <label class="market-name" for="market-${esc(m.id)}" style="cursor:pointer">${esc(m.name)}</label>
        ${m.kind === 'custom' ? '<span class="tag custom">بازار سفارشی</span>' : ''}
        <span class="market-risk">سطح ریسک ${toFaDigits(m.riskLevel)} از ۱۰</span>
        <div class="market-figures">
          <span class="market-weight">${formatPercent(weight)}</span>
          <span class="market-amount">${formatToman(amount)}</span>
        </div>
      </div>
      ${m.description ? `<div class="market-desc">${esc(m.description)}</div>` : ''}
      ${overrideHtml}
      ${!enabled ? '<div class="market-note">حذف‌شده توسط مشاور — سهم این بازار صفر شده و بین بازارهای تأییدشده بازتوزیع شده است.</div>' : ''}
      ${detailsHtml}
      ${notesHtml}
    </div>`;
}

function renderProposalSection(locked) {
  const d = state.detail;
  const a = d.submission.assessment;
  const cyc = state.local.cycle || { iranRegime: 'neutral', pringStage: 3 };
  const regimeOpts = Object.values(IRAN_REGIMES).map((r) => `<option value="${esc(r.key)}" ${cyc.iranRegime === r.key ? 'selected' : ''}>${esc(r.label)}</option>`).join('');
  const stageOpts = Object.values(PRING_STAGES).map((s) => `<option value="${s.stage}" ${Number(cyc.pringStage) === s.stage ? 'selected' : ''}>${esc(s.label)}</option>`).join('');
  const proposals = computeProposals({
    riskScore: a.riskScore,
    horizon: a.inputs.horizon,
    maxLoss: a.inputs.maxLoss,
    investAmount: state.local.investAmount,
    markets: d.markets,
    enabledIds: [...state.local.enabledIds],
    disabledSubIds: [...state.local.disabledSubs],
    cycle: { iranRegime: cyc.iranRegime, pringStage: Number(cyc.pringStage) },
    iranOnly: Boolean(state.local.iranOnly),
  });
  const cards = proposals.map((p) => {
    const al = p.allocation;
    if (!al.ok) return '';
    const rows = al.items.filter((i) => i.weight > 0).map((i) => `<div class="small" style="display:flex;justify-content:space-between;gap:8px"><span>${esc(i.name)}</span><b>${formatPercent(i.weight)}</b></div>`).join('');
    const over = al.estDrawdown > a.inputs.maxLoss + 0.5;
    return `
      <div class="market-box enabled" style="flex:1 1 230px;min-width:215px">
        <div class="market-head" style="flex-wrap:wrap"><b class="market-name">${esc(p.label)}</b></div>
        <div class="market-desc">${esc(p.subtitle)}</div>
        <div style="display:flex;flex-direction:column;gap:3px;margin:8px 0">${rows}</div>
        <div class="muted small">ریسکی: ${formatPercent(al.riskyWeight, 0)} • افت برآوردی: <b>${formatPercent(al.estDrawdown)}</b> • نمره ریسک سبد: ${formatDecimal(al.portfolioRiskScore, 1)}</div>
        ${al.warnings.length ? `<div class="market-note">${al.warnings.map((w) => fa(w)).join(' ')}</div>` : ''}
        <div style="margin-top:8px"><button type="button" class="btn btn-primary btn-sm" data-action="apply-proposal" data-id="${esc(p.id)}" ${locked ? 'disabled' : ''}>انتخاب این سبد</button></div>
      </div>`;
  }).join('');
  return `
    <div class="card" style="margin-bottom:14px">
      <div class="sub-title" style="margin-top:0">پیشنهادهای سبد (۲ تا ۳ گزینه برای انتخاب مشاور)</div>
      <p class="hint" style="margin-bottom:10px">چرخه اقتصادی ایران و مرحله چرخه آمریکا (مدل شش‌مرحله‌ای مارتین پرینگ) را انتخاب کنید؛ سه سبد محافظه‌کار، متعادل و چرخه‌ای ساخته می‌شود. برای اعمال هر سبد، دکمه «انتخاب این سبد» را بزنید و سپس ذخیره کنید. با تیک «فقط بازار ایران»، فقط ابزارهای قابل خرید در بورس/فرابورس می‌مانند: سهام ایران، همه انواع اصلی صندوق‌های ایران (درآمد ثابت، تضمین سرمایه، سهامی شاخصی و عادی، مختلط، بخشی، اهرمی، جسورانه، خصوصی، فراصندوق، پروژه‌ای، املاک، طلا، نقره و کالایی)، صندوق طلا و صندوق نقره/کالایی؛ بورس آمریکا، رمزارز، صندوق بین‌المللی و طلا و سکه فیزیکی حذف می‌شوند و تنوع‌بخشی سهام (حداقل ۱۰ تا ۱۵ سهم، هر سهم حداکثر ۱۵٪ و هر صنعت حداکثر ۳۰٪ بخش سهام) اعمال می‌شود.</p>
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="flex:1 1 240px;margin:0">
          <label class="label" for="cycle-regime">چرخه اقتصادی ایران</label>
          <select class="input" id="cycle-regime" ${locked ? 'disabled' : ''}>${regimeOpts}</select>
        </div>
        <div class="field" style="flex:1 1 280px;margin:0">
          <label class="label" for="pring-stage">مرحله چرخه آمریکا — مارتین پرینگ</label>
          <select class="input" id="pring-stage" ${locked ? 'disabled' : ''}>${stageOpts}</select>
        </div>
        <label class="small" style="display:flex;gap:6px;align-items:center;padding-bottom:10px"><input type="checkbox" id="iran-only-toggle" ${state.local.iranOnly ? 'checked' : ''} ${locked ? 'disabled' : ''}> فقط بازار ایران (بورس ایران، صندوق‌های ایران و فلزات)</label>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">${cards}</div>
    </div>`;
}

function renderPortfolioArea() {
  const area = $('#portfolio-area');
  if (!area || !state.detail || !state.local) return;
  const d = state.detail;
  const a = d.submission.assessment;
  const alloc = localAllocation();
  const targetLoss = a.inputs.maxLoss;
  const locked = Boolean(d.submission.locked);
  const overrideCount = Object.keys(state.local.overrides).length;
  const proposalsHtml = renderProposalSection(locked);

  const marketsHtml = (d.markets || []).map((m) => renderMarketBox(m, alloc)).join('');

  const warnings = (alloc.warnings || []).map((w) => `<li>${fa(w)}</li>`).join('');
  const notes = (alloc.notes || []).map((n) => `<li>${fa(n)}</li>`).join('');

  area.innerHTML = `
    ${locked ? '<div class="lock-banner">🔒 این گزارش توسط مشاور قفل شده است (نسخه نهایی). برای ویرایش مبلغ، بازارها، زیربخش‌ها یا درصدهای دستی، ابتدا از بالای صفحه «باز کردن قفل گزارش» را بزنید. تولید مجدد تحلیل هوش مصنوعی آزاد است.</div>' : ''}
    <div class="portfolio-toolbar">
      <div class="amount-editor">
        <div class="field">
          <label class="label" for="invest-amount-input">مبلغ سرمایه‌گذاری (قابل ویرایش)</label>
          <div class="money-input">
            <input class="input ltr" id="invest-amount-input" inputmode="numeric" value="${esc(groupDigits(String(state.local.investAmount)))}" aria-label="مبلغ سرمایه‌گذاری" ${locked ? 'disabled' : ''}>
            <span class="unit">تومان</span>
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="apply-amount" ${locked ? 'disabled' : ''}>اعمال مبلغ</button>
      </div>
      <div class="muted small">مبلغ اعلام‌شده سرمایه‌گذار: ${formatToman(d.submission.investAmount)}${state.local.investAmount !== d.submission.investAmount ? ' • مبلغ فعلی توسط مشاور تغییر کرده است' : ''}</div>
    </div>

    ${proposalsHtml}
    <div class="market-list">${marketsHtml}</div>

    <div class="summary-strip">
      <div class="summary-item"><div class="si-label">جمع درصد سبد</div><div class="si-value">${formatPercent(alloc.totalWeight || 0)}</div></div>
      <div class="summary-item"><div class="si-label">دارایی‌های ریسکی (سهام، رمزارز، سفارشی)</div><div class="si-value">${formatPercent(alloc.riskyWeight || 0, 0)}</div></div>
      <div class="summary-item"><div class="si-label">صندوق‌ها و فلزات (لایه کاهنده نوسان)</div><div class="si-value">${formatPercent(alloc.safeWeight || 0, 0)}</div></div>
      <div class="summary-item ${(alloc.estDrawdown || 0) > targetLoss ? 'danger' : ''}"><div class="si-label">افت برآوردی در سناریوی بحرانی (سقف تحمل ضرر: ${formatPercent(targetLoss, 0)})</div><div class="si-value">${formatPercent(alloc.estDrawdown || 0)}</div></div>
    </div>
    <div class="muted small">مبلغ کل سبد: ${formatToman(state.local.investAmount)} • نمره ریسک وزنی سبد: ${formatDecimal(alloc.portfolioRiskScore || 0, 1)} از ۱۰ • بازارهای فعال: ${toFaDigits(state.local.enabledIds.size)} از ${toFaDigits((d.markets || []).length)}${overrideCount ? ` • درصدهای دستی فعال: ${toFaDigits(overrideCount)}` : ''}</div>

    ${warnings ? `<div class="warnings-box"><strong>هشدارهای موتور تخصیص سبد:</strong><ul>${warnings}</ul></div>` : ''}
    ${notes ? `<div class="notes-box"><strong>نکات موتور تخصیص:</strong><ul>${notes}</ul></div>` : ''}

    <div class="portfolio-actions">
      <button type="button" class="btn btn-primary" data-action="save-portfolio" ${state.local.dirty && !locked ? '' : 'disabled'}>ذخیره تنظیمات سبد</button>
      <button type="button" class="btn btn-ghost" data-action="reset-portfolio" ${state.local.dirty && !locked ? '' : 'disabled'}>بازگشت به حالت ذخیره‌شده</button>
      ${overrideCount ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-overrides" ${locked ? 'disabled' : ''}>پاک کردن ${toFaDigits(overrideCount)} درصد دستی</button>` : ''}
      <span class="state-chip ${state.local.dirty ? 'dirty' : 'saved'}">${locked ? 'قفل‌شده' : state.local.dirty ? 'تغییرات ذخیره‌نشده' : 'تنظیمات ذخیره‌شده'}</span>
    </div>`;

  renderStaleSlot();
}

function renderStaleSlot() {
  const slot = $('#ai-stale-slot');
  if (!slot || !state.detail || !state.local) return;
  const parts = [];
  if (state.local.dirty) parts.push('تغییرات سبد هنوز ذخیره نشده است؛ برای تحلیل هماهنگ ابتدا ذخیره کنید.');
  if (state.detail.aiStale) parts.push('تنظیمات ذخیره‌شده سبد (مبلغ یا بازارها) پس از آخرین تحلیل تغییر کرده است؛ متن تحلیل مربوط به ترکیب قبلی است.');
  if (!parts.length) {
    slot.innerHTML = '';
    return;
  }
  slot.innerHTML = `
    <div class="stale-banner">
      <span>⚠ ${esc(parts.join(' '))}</span>
      ${state.detail.aiStale && !state.local.dirty ? '<button type="button" class="btn btn-secondary btn-sm" data-action="regenerate-ai">بروزرسانی تحلیل</button>' : ''}
    </div>`;
}

async function savePortfolio() {
  const d = state.detail;
  if (!d || !state.local) return false;
  try {
    const res = await fetch(`/api/admin/submissions/${d.submission.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        investAmount: state.local.investAmount,
        enabledMarketIds: [...state.local.enabledIds],
        disabledSubIds: [...state.local.disabledSubs],
        overrides: state.local.overrides,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast(data.error || 'ذخیره تنظیمات انجام نشد.', 'error'); return false; }
    const y = window.scrollY;
    state.detail = data.detail;
    initLocal();
    renderDetailView();
    window.scrollTo(0, y);
    toast('تنظیمات سبد ذخیره شد.', 'success');
    return true;
  } catch {
    toast('ارتباط با سرور برقرار نشد.', 'error');
    return false;
  }
}

async function regenerateAi() {
  if (state.busy || !state.detail) return;
  state.busy = true;
  try {
    if (state.local.dirty) {
      const saved = await savePortfolio();
      if (!saved) return;
    }
    $$('#view-detail [data-action="regenerate-ai"]').forEach((b) => { b.disabled = true; });
    const headerBtn = $$('#view-detail [data-action="regenerate-ai"]').find((b) => b.textContent.includes('تولید مجدد'));
    const headerBtnOld = headerBtn ? headerBtn.innerHTML : '';
    if (headerBtn) headerBtn.innerHTML = '<span class="spinner"></span> در حال تحلیل…';

    const id = state.detail.submission.id;
    const res = await fetch(`/api/admin/submissions/${id}/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (headerBtn) headerBtn.innerHTML = headerBtnOld;
      toast(data.error || 'تولید تحلیل انجام نشد.', 'error');
      return;
    }
    const y = window.scrollY;
    state.detail = data.detail;
    initLocal();
    renderDetailView();
    window.scrollTo(0, y);
    const st = data.detail.aiStatus;
    if (st === 'done') toast('تحلیل هوش مصنوعی بروزرسانی شد.', 'success');
    else if (st === 'failed') toast('اتصال به هوش مصنوعی برقرار نشد؛ تحلیل جایگزین با موتور قوانین ثبت شد.', 'error');
    else toast('تحلیل با موتور قوانین بروزرسانی شد (کلید AI تنظیم نشده است).', 'success');
  } catch {
    toast('ارتباط با سرور برقرار نشد.', 'error');
  } finally {
    state.busy = false;
  }
}

function buildReportText() {
  const d = state.detail;
  if (!d) return '';
  const sub = d.submission;
  const a = sub.assessment;
  const inp = a.inputs;
  const alloc = localAllocation();
  const ai = d.ai;
  const lines = [];
  const hr = '──────────────────────────────';

  lines.push('گزارش ریسک‌سنجی و پیشنهاد سبد سرمایه‌گذاری');
  lines.push('Mrcapitali | دستیار مدیریت دارایی');
  lines.push(`نام سرمایه‌گذار: ${sub.name}`);
  lines.push(`کد پیگیری: ${sub.ref} | تاریخ ثبت: ${sub.createdAtFa}`);
  lines.push(hr);
  lines.push('بخش اول: میزان ریسک و خصوصیات ریسک');
  lines.push(`• نمره ریسک نهایی: ${toFaDigits(a.riskScore)} از ۱۰ — ${a.band.label}`);
  lines.push(`• مرحله ۱ ظرفیت مالی: ${formatDecimal(a.stage1.score, 1)} از ۱۰`);
  const s2rep = a.stage2 || {};
  const glRep = s2rep.gl || s2rep;
  const dosRep = s2rep.dospert || null;
  const arabRep = s2rep.arab || null;
  lines.push(`• مرحله ۲ تحمل روان‌شناختی (ترکیب سه آزمون): ${formatDecimal(s2rep.normalized, 1)} از ۱۰`);
  lines.push(`  - آزمون اول گریبل-لیتون (۱۳ گویه): خام ${toFaDigits(glRep.raw)} از ${toFaDigits(glRep.max)} — ${glRep.bandLabel} (${formatDecimal(glRep.normalized, 1)} از ۱۰)`);
  if (dosRep) lines.push(`  - آزمون دوم DOSPERT (۶ گویه مالی): خام ${toFaDigits(dosRep.raw)} از ${toFaDigits(dosRep.max)} — ${dosRep.bandLabel} (${formatDecimal(dosRep.normalized, 1)} از ۱۰)`);
  if (arabRep) lines.push(`  - آزمون سوم ARAB (۱۲ گویه سناریومحور): خام ${toFaDigits(arabRep.raw)} از ${toFaDigits(arabRep.max)} — ${arabRep.bandLabel} (${formatDecimal(arabRep.normalized, 1)} از ۱۰)`);
  if (s2rep.compositeRule) lines.push(`• روش ترکیب آزمون‌های روان‌شناختی: ${s2rep.compositeRule}`);
  lines.push(`• روش ترکیب دو مرحله: ${a.combine.rule}${a.combine.horizonCap !== null ? ` (سقف افق: ${toFaDigits(a.combine.horizonCap)} از ۱۰)` : ''}`);
  lines.push('');
  lines.push('خصوصیات ریسک:');
  for (const t of a.traits) lines.push(`- ${t.label}: ${t.value} — ${t.text}`);
  if (a.flags.length) {
    lines.push('');
    lines.push('ناسازگاری‌ها و نکات کلیدی:');
    for (const f of a.flags) lines.push(`- ${f.text}`);
  }
  lines.push('');
  lines.push('اطلاعات فردی و مالی:');
  lines.push(`- شغل: ${inp.jobLabel} | سن: ${toFaDigits(a.age)} سال | مالک مسکن: ${inp.isHomeowner ? 'بله' : 'خیر'}`);
  lines.push(`- کل سرمایه: ${formatToman(inp.totalCapital)} | مبلغ سرمایه‌گذاری اعلام‌شده: ${formatToman(inp.investAmount)} (${formatPercent(inp.investRatioPct, 0)} از کل سرمایه)`);
  lines.push(`- هدف: ${inp.goalLabel}${inp.goalDesc ? ` (${inp.goalDesc})` : ''} | افق: ${inp.horizonLabel} | سقف تحمل ضرر: ${formatPercent(inp.maxLoss, 0)}`);
  lines.push('');
  lines.push('پاسخ‌های خام آزمون اول (گریبل-لیتون ۱۳ گویه‌ای):');
  for (const q of GL_QUESTIONS) {
    const det = (glRep.detail || []).find((x) => x.id === q.id);
    const opt = q.options.find((o) => o.key === det?.answer);
    lines.push(`${toFaDigits(q.id)}. ${opt?.text || '—'} (${toFaDigits(det?.points ?? 0)} از ${toFaDigits(det?.maxPoints ?? 0)})`);
  }
  if (dosRep) {
    lines.push('');
    lines.push('پاسخ‌های خام آزمون دوم (DOSPERT ۶ گویه مالی):');
    for (const q of DOSPERT_QUESTIONS) {
      const det = (dosRep.detail || []).find((x) => x.id === q.id);
      const opt = q.options.find((o) => o.key === det?.answer);
      lines.push(`${toFaDigits(q.id)}. ${q.text} → ${opt?.text || '—'} (${toFaDigits(det?.points ?? 0)} از ${toFaDigits(det?.maxPoints ?? 0)})`);
    }
  }
  if (arabRep) {
    lines.push('');
    lines.push('پاسخ‌های خام آزمون سوم (ARAB ۱۲ گویه سناریومحور):');
    for (const q of ARAB_QUESTIONS) {
      const det = (arabRep.detail || []).find((x) => x.id === q.id);
      const opt = q.options.find((o) => o.key === det?.answer);
      lines.push(`${toFaDigits(q.id)}. ${q.text} → ${opt?.text || '—'} (${toFaDigits(det?.points ?? 0)} از ${toFaDigits(det?.maxPoints ?? 0)})`);
    }
  }
  lines.push(hr);
  lines.push('بخش دوم: تحلیل ریسک‌پذیری و پیشنهاد چینش سبد');
  if (alloc.params?.cycle && (alloc.params.cycle.iranRegime !== 'neutral' || alloc.params.cycle.pringStage !== 3)) {
    lines.push(`چرخه اقتصادی: ${alloc.params.cycle.iranLabel} | مرحله چرخه آمریکا (پرینگ): ${alloc.params.cycle.pringLabel}`);
  }
  if (alloc.params?.iranOnly) lines.push('حالت سبد: فقط بازار ایران (بدون بورس آمریکا، رمزارز و صندوق‌های بین‌المللی)');
  if (ai) {
    lines.push(`منبع تحلیل: ${ai.source === 'ai' ? `هوش مصنوعی (${ai.model || ''})` : 'موتور قوانین داخلی'}${d.aiStale ? ' — توجه: تنظیمات سبد پس از تحلیل تغییر کرده است' : ''}`);
    lines.push('');
    lines.push('تحلیل ریسک‌پذیری:');
    lines.push(ai.risk_analysis || '');
    if (ai.risk_traits?.length) {
      lines.push('');
      lines.push('ویژگی‌های کلیدی ریسک:');
      for (const t of ai.risk_traits) lines.push(`- ${t}`);
    }
    if (ai.behavioral_flags?.length) {
      lines.push('');
      lines.push('نکات رفتاری:');
      for (const t of ai.behavioral_flags) lines.push(`- ${t}`);
    }
    if (ai.recommendations?.length) {
      lines.push('');
      lines.push('توصیه‌های عملی:');
      ai.recommendations.forEach((t, i) => lines.push(`${toFaDigits(i + 1)}. ${t}`));
    }
    if (ai.portfolio_commentary) {
      lines.push('');
      lines.push('تحلیل چینش سبد:');
      lines.push(ai.portfolio_commentary);
    }
    if (ai.allocation_notes?.length) {
      lines.push('');
      lines.push('اقدامات به تفکیک بازار:');
      for (const n of ai.allocation_notes) lines.push(`- ${n.market}: ${n.note}`);
    }
    if (ai.warnings?.length) {
      lines.push('');
      lines.push('هشدارها:');
      for (const w of ai.warnings) lines.push(`- ${w}`);
    }
  } else {
    lines.push('هنوز تحلیلی برای این درخواست ثبت نشده است.');
  }
  lines.push('');
  lines.push(`پیشنهاد چینش سبد — مبلغ سرمایه‌گذاری: ${formatToman(state.local.investAmount)}`);
  for (const item of alloc.items) {
    if (item.enabled && item.weight > 0) {
      lines.push(`- ${item.name}: ${formatPercent(item.weight)} — ${formatToman(item.amount)}`);
      for (const dd of item.details || []) {
        if (dd.enabled === false || dd.weight === 0) lines.push(`    • ${dd.label}: حذف‌شده توسط مشاور (۰٪)`);
        else lines.push(`    • ${dd.label}: ${formatPercent(dd.weight)} — ${formatToman(dd.amount)} (${dd.note})`);
      }
      if (item.notes?.length) lines.push(`    ${item.notes.join(' ')}`);
    } else if (!item.enabled) {
      lines.push(`- ${item.name}: حذف‌شده توسط مشاور (۰٪)`);
    } else {
      lines.push(`- ${item.name}: فعال اما بدون تخصیص (۰٪)`);
    }
  }
  lines.push(`جمع درصد سبد: ${formatPercent(alloc.totalWeight || 0)} | دارایی‌های ریسکی: ${formatPercent(alloc.riskyWeight || 0, 0)} | صندوق‌ها و فلزات: ${formatPercent(alloc.safeWeight || 0, 0)}`);
  lines.push(`افت برآوردی در سناریوی بحرانی: ${formatPercent(alloc.estDrawdown || 0)} (سقف تحمل ضرر سرمایه‌گذار: ${formatPercent(inp.maxLoss, 0)})`);
  if (alloc.warnings?.length) {
    lines.push('هشدارهای موتور تخصیص:');
    for (const w of alloc.warnings) lines.push(`- ${w}`);
  }
  lines.push(hr);
  lines.push('Mrcapitali — این گزارش صرفاً ابزار تحلیل و مستندسازی است و توصیه قطعی خرید یا فروش نیست. سرمایه‌گذاری ریسک از دست دادن سرمایه دارد و هیچ سبدی تضمین سود نیست.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// delegated events (click / change / input)
// ---------------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === 'toggle-password') {
    const pw = $('#login-password');
    if (!pw) return;
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    btn.textContent = show ? 'پنهان' : 'نمایش';
    pw.focus();
    return;
  }

  if (action === 'copy-link') {
    const input = $('#form-link-input');
    if (!input) return;
    const ok = await copyText(input.value);
    toast(ok ? 'لینک کپی شد.' : 'کپی خودکار ممکن نشد؛ لینک را دستی انتخاب و کپی کنید.', ok ? 'success' : 'error');
    return;
  }

  if (action === 'copy-invite-link') {
    const id = Number(btn.dataset.id);
    const inv = (state.overview?.invites || []).find((x) => x.id === id);
    if (!inv) return;
    const ok = await copyText(inv.link);
    toast(ok ? 'لینک اختصاصی کپی شد.' : 'کپی خودکار ممکن نشد؛ لینک را دستی کپی کنید.', ok ? 'success' : 'error');
    return;
  }

  if (action === 'revoke-invite') {
    const id = Number(btn.dataset.id);
    const label = btn.dataset.label || '';
    if (!window.confirm(`لینک اختصاصی «${label}» لغو شود؟ بعد از آن این لینک دیگر کار نمی‌کند.`)) return;
    try {
      const res = await fetch(`/api/admin/invites/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast(data.error || 'لغو لینک انجام نشد.', 'error'); return; }
      state.overview.invites = data.invites;
      renderLink();
      toast('لینک اختصاصی لغو شد.', 'success');
    } catch {
      toast('ارتباط با سرور برقرار نشد.', 'error');
    }
    return;
  }

  if (action === 'toggle-lock') {
    const id = Number(btn.dataset.id);
    const locked = btn.dataset.locked === '1';
    const next = !locked;
    const msg = next
      ? 'گزارش قفل شود؟ در حالت قفل، تغییر مبلغ، بازارها، زیربخش‌ها، درصدهای دستی و حذف درخواست مسدود می‌شود.'
      : 'قفل گزارش باز شود و امکان ویرایش دوباره فعال گردد؟';
    if (!window.confirm(msg)) return;
    try {
      const res = await fetch(`/api/admin/submissions/${id}/lock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locked: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast(data.error || 'تغییر وضعیت قفل انجام نشد.', 'error'); return; }
      const y = window.scrollY;
      state.detail = data.detail;
      initLocal();
      renderDetailView();
      window.scrollTo(0, y);
      toast(next ? 'گزارش قفل شد.' : 'قفل گزارش باز شد.', 'success');
    } catch {
      toast('ارتباط با سرور برقرار نشد.', 'error');
    }
    return;
  }

  if (action === 'email-report') {
    const id = Number(btn.dataset.id);
    const d = state.detail;
    if (!d) return;
    const to = d.submission.contactEmail || '';
    if (!to) { toast('ایمیل سرمایه‌گذار ثبت نشده است؛ می‌توانید گزارش را کپی یا چاپ کنید.', 'error'); return; }
    const reportText = buildReportText();
    const subject = `گزارش ریسک‌سنجی و پیشنهاد سبد — Mrcapitali (${d.submission.ref})`;
    try {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> در حال ارسال…';
      const res = await fetch(`/api/admin/submissions/${id}/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const y = window.scrollY;
        state.detail = data.detail;
        initLocal();
        renderDetailView();
        window.scrollTo(0, y);
        toast(`گزارش به ${to} ایمیل شد.`, 'success');
        return;
      }
      if (data.configured === false) {
        // No email service configured: open the advisor's own mail app with the report prefilled.
        const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(reportText)}`;
        window.location.href = mailto;
        toast('سرویس ایمیل خودکار تنظیم نشده است؛ برنامه ایمیل شما با متن گزارش باز شد.', 'success');
        return;
      }
      toast(data.error || 'ارسال ایمیل انجام نشد.', 'error');
    } catch {
      const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(reportText)}`;
      window.location.href = mailto;
      toast('ارتباط با سرور برقرار نشد؛ برنامه ایمیل شما با متن گزارش باز شد.', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'ایمیل گزارش به سرمایه‌گذار';
    }
    return;
  }

  if (action === 'apply-proposal') {
    if (!state.detail || !state.local || state.detail.submission.locked) return;
    const d = state.detail;
    const a = d.submission.assessment;
    const cyc = state.local.cycle || { iranRegime: 'neutral', pringStage: 3 };
    const proposals = computeProposals({
      riskScore: a.riskScore,
      horizon: a.inputs.horizon,
      maxLoss: a.inputs.maxLoss,
      investAmount: state.local.investAmount,
      markets: d.markets,
      enabledIds: [...state.local.enabledIds],
      disabledSubIds: [...state.local.disabledSubs],
      cycle: { iranRegime: cyc.iranRegime, pringStage: Number(cyc.pringStage) },
      iranOnly: Boolean(state.local.iranOnly),
    });
    const chosen = proposals.find((p) => p.id === btn.dataset.id);
    if (!chosen || !chosen.allocation.ok) { toast('این سبد قابل اعمال نیست.', 'error'); return; }
    const al = chosen.allocation;
    const valid = new Set((d.markets || []).map((m) => m.id));
    state.local.enabledIds = new Set(al.items.filter((i) => i.enabled && valid.has(i.id)).map((i) => i.id));
    state.local.overrides = {};
    for (const it of al.items) {
      if (it.enabled && it.weight > 0 && valid.has(it.id)) state.local.overrides[it.id] = Math.round(it.weight * 10) / 10;
    }
    if (state.local.iranOnly) state.local.disabledSubs.add('funds_us');
    else state.local.disabledSubs.delete('funds_us');
    state.local.dirty = true;
    renderPortfolioArea();
    toast(`سبد «${chosen.label}» انتخاب شد. برای ثبت نهایی، «ذخیره تنظیمات سبد» را بزنید.`);
    return;
  }

  if (action === 'clear-overrides') {
    if (!state.local || !Object.keys(state.local.overrides).length) return;
    state.local.overrides = {};
    state.local.dirty = true;
    renderPortfolioArea();
    toast('همه درصدهای دستی پاک شدند؛ تخصیص خودکار موتور اعمال شد.');
    return;
  }

  if (action === 'fetch-literature') {
    const q = $('#literature-q')?.value.trim() || '';
    const out = $('#literature-results');
    if (!out) return;
    btn.disabled = true;
    out.innerHTML = '<p class="muted small">در حال جست‌وجو در منابع علمی…</p>';
    try {
      const res = await fetch(`/api/admin/literature?q=${encodeURIComponent(q)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        out.innerHTML = `<div class="alert alert-warn">${esc(data.error || 'جست‌وجوی منابع علمی انجام نشد.')}</div>`;
        return;
      }
      const items = data.results || [];
      out.innerHTML = items.length
        ? `<p class="muted small">${toFaDigits(items.length)} مقاله جدید برای «${esc(data.query)}»${data.cached ? ' (از حافظه موقت)' : ''} — مقالات ۲۰۲۱ به بعد:</p>` + items.map((r) => `
          <div class="lit-item">
            <div class="lit-title">${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a>` : esc(r.title)}</div>
            <div class="lit-meta muted small">${[r.authors, r.journal, r.year ? toFaDigits(r.year) : null, r.citedBy ? `${toFaDigits(r.citedBy)} استناد` : null].filter(Boolean).map(esc).join(' • ')}</div>
          </div>`).join('')
        : '<p class="muted small">مقاله‌ای با این عبارت پیدا نشد. عبارت دیگری را امتحان کنید.</p>';
    } catch {
      out.innerHTML = '<div class="alert alert-warn">ارتباط با سرویس منابع علمی برقرار نشد.</div>';
    } finally {
      btn.disabled = false;
    }
    return;
  }

  if (action === 'rotate-link') {
    const ok = window.confirm('با ساخت لینک جدید، لینک قبلی بلافاصله غیرفعال می‌شود و دیگر قابل استفاده نیست. ادامه می‌دهید؟');
    if (!ok) return;
    try {
      const res = await fetch('/api/admin/form-link/rotate', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast(data.error || 'ساخت لینک جدید انجام نشد.', 'error'); return; }
      state.overview.formLink = data.formLink;
      renderLink();
      toast('لینک جدید ساخته شد و لینک قبلی غیرفعال شد.', 'success');
    } catch {
      toast('ارتباط با سرور برقرار نشد.', 'error');
    }
    return;
  }

  if (action === 'edit-market') {
    state.editingMarketId = btn.dataset.id;
    renderMarkets();
    const form = $('#market-form');
    if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (action === 'cancel-edit-market') {
    state.editingMarketId = null;
    renderMarkets();
    return;
  }

  if (action === 'delete-market') {
    const id = btn.dataset.id;
    const name = btn.dataset.name || '';
    const ok = window.confirm(`بازار «${name}» حذف شود؟ این بازار از فهرست تخصیص همه درخواست‌ها حذف می‌شود.`);
    if (!ok) return;
    try {
      const res = await fetch(`/api/admin/markets/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast(data.error || 'حذف بازار انجام نشد.', 'error'); return; }
      state.editingMarketId = null;
      await loadOverview();
      toast('بازار حذف شد.', 'success');
    } catch {
      toast('ارتباط با سرور برقرار نشد.', 'error');
    }
    return;
  }

  if (action === 'back-inbox') {
    location.hash = '#/inbox';
    return;
  }

  if (action === 'copy-report') {
    const ok = await copyText(buildReportText());
    toast(ok ? 'گزارش کامل کپی شد.' : 'کپی خودکار ممکن نشد.', ok ? 'success' : 'error');
    return;
  }

  if (action === 'print-report') {
    window.print();
    return;
  }

  if (action === 'delete-submission') {
    const id = Number(btn.dataset.id);
    const name = state.detail?.submission?.name || '';
    const ok = window.confirm(`درخواست «${name}» و همه اطلاعات آن برای همیشه حذف شود؟ این عملیات قابل بازگشت نیست.`);
    if (!ok) return;
    try {
      const res = await fetch(`/api/admin/submissions/${id}`, { method: 'DELETE' });
      if (!res.ok) { toast('حذف درخواست انجام نشد.', 'error'); return; }
      state.detail = null;
      state.local = null;
      toast('درخواست حذف شد.', 'success');
      location.hash = '#/inbox';
      await loadOverview();
    } catch {
      toast('ارتباط با سرور برقرار نشد.', 'error');
    }
    return;
  }

  if (action === 'apply-amount') {
    const input = $('#invest-amount-input');
    if (!input || !state.local) return;
    const val = parseAmountInput(input.value);
    if (!(val >= 1000) || val > 100000000000000) {
      toast('مبلغ معتبر وارد کنید (حداقل ۱٬۰۰۰ تومان).', 'error');
      input.value = groupDigits(String(state.local.investAmount));
      return;
    }
    if (val !== state.local.investAmount) {
      state.local.investAmount = val;
      state.local.dirty = true;
    }
    renderPortfolioArea();
    toast('مبلغ جدید اعمال شد. برای ذخیره، «ذخیره تنظیمات سبد» را بزنید.');
    return;
  }

  if (action === 'reset-portfolio') {
    if (!state.detail) return;
    initLocal();
    renderDetailView();
    toast('به حالت ذخیره‌شده بازگشت.');
    return;
  }

  if (action === 'save-portfolio') {
    btn.disabled = true;
    const old = btn.textContent;
    btn.innerHTML = '<span class="spinner"></span> در حال ذخیره…';
    const ok = await savePortfolio();
    if (!ok) { btn.disabled = false; btn.textContent = old; }
    return;
  }

  if (action === 'regenerate-ai') {
    void regenerateAi();
  }
});

$('#view-detail').addEventListener('change', (e) => {
  if (!state.detail || !state.local) return;
  if (state.detail.submission.locked) return;

  if (e.target.id === 'cycle-regime' || e.target.id === 'pring-stage' || e.target.id === 'iran-only-toggle') {
    const cyc = state.local.cycle || { iranRegime: 'neutral', pringStage: 3 };
    if (e.target.id === 'cycle-regime') state.local.cycle = { ...cyc, iranRegime: e.target.value };
    if (e.target.id === 'pring-stage') state.local.cycle = { ...cyc, pringStage: Number(e.target.value) || 3 };
    if (e.target.id === 'iran-only-toggle') state.local.iranOnly = e.target.checked;
    renderPortfolioArea();
    return;
  }

  const sub = e.target.closest('input.sub-check');
  if (sub) {
    const subId = sub.dataset.subId;
    if (sub.checked) state.local.disabledSubs.delete(subId);
    else state.local.disabledSubs.add(subId);
    state.local.dirty = true;
    renderPortfolioArea();
    return;
  }

  const ov = e.target.closest('input.override-input');
  if (ov) {
    const id = ov.dataset.overrideId;
    const raw = ov.value.trim();
    if (raw === '') {
      if (state.local.overrides[id] !== undefined) {
        delete state.local.overrides[id];
        state.local.dirty = true;
      }
      renderPortfolioArea();
      return;
    }
    const val = Number(raw);
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      toast('درصد دستی باید عددی بین ۰ تا ۱۰۰ باشد.', 'error');
      renderPortfolioArea();
      return;
    }
    const next = { ...state.local.overrides, [id]: Math.round(val * 10) / 10 };
    const sum = Object.values(next).reduce((s, v) => s + v, 0);
    if (sum > 100.5) {
      toast('مجموع درصدهای دستی نمی‌تواند از ۱۰۰٪ بیشتر باشد.', 'error');
      renderPortfolioArea();
      return;
    }
    state.local.overrides = next;
    state.local.dirty = true;
    renderPortfolioArea();
    return;
  }

  const cb = e.target.closest('input.market-check');
  if (!cb) return;
  const id = cb.dataset.marketId;
  if (cb.checked) state.local.enabledIds.add(id);
  else {
    state.local.enabledIds.delete(id);
    delete state.local.overrides[id];
  }
  if (state.local.enabledIds.size === 0) {
    state.local.enabledIds.add(id);
    toast('حداقل یک بازار باید فعال بماند.', 'error');
    renderPortfolioArea();
    return;
  }
  state.local.dirty = true;
  renderPortfolioArea();
});

$('#view-detail').addEventListener('input', (e) => {
  if (e.target && e.target.id === 'invest-amount-input') {
    e.target.value = groupDigits(e.target.value);
  }
});

// ---------------------------------------------------------------------------
// settings view
// ---------------------------------------------------------------------------
function renderSettings() {
  const ov = state.overview;
  if (!ov) return;
  const llm = ov.llm || {};
  const emailCfg = ov.email || {};
  $('#settings-content').innerHTML = `
    <div class="settings-grid">
      <div class="card">
        <div class="sub-title" style="margin-top:0">تغییر رمز عبور مدیریت</div>
        <form id="password-form" novalidate>
          <div class="field">
            <label class="label" for="pw-current">رمز عبور فعلی</label>
            <input class="input ltr" type="password" id="pw-current" autocomplete="current-password" placeholder="••••••••">
          </div>
          <div class="field">
            <label class="label" for="pw-new">رمز عبور جدید</label>
            <input class="input ltr" type="password" id="pw-new" autocomplete="new-password" placeholder="حداقل ۱۰ کاراکتر شامل حرف و عدد">
          </div>
          <div class="field">
            <label class="label" for="pw-confirm">تکرار رمز عبور جدید</label>
            <input class="input ltr" type="password" id="pw-confirm" autocomplete="new-password" placeholder="رمز جدید را دوباره وارد کنید">
          </div>
          <div id="pw-error" class="alert alert-danger hidden"></div>
          <button type="submit" id="pw-submit" class="btn btn-primary">تغییر رمز عبور</button>
          <p class="hint" style="margin-top:10px">با تغییر رمز، تمام نشست‌های دیگر بسته می‌شوند و همین مرورگر وارد می‌ماند. رمز جدید به صورت هش Argon2id ذخیره می‌شود و نسخه متنی آن در فایل‌ها نمی‌ماند.</p>
        </form>
      </div>
      <div class="card">
        <div class="sub-title" style="margin-top:0">وضعیت امنیتی و دسترسی</div>
        <ul class="info-list">
          <li>ورود به پنل: رمز عبور مدیریت + کوکی امضاشده HttpOnly با اعتبار ۱۴ روز؛ بعد از ۱۰ تلاش ناموفق در ۱۵ دقیقه، ورود موقتاً قفل می‌شود.</li>
          <li>هوش مصنوعی: ${llm.configured ? `فعال (${esc(llm.model || '')})` : 'تنظیم نشده — تحلیل با موتور قوانین'}</li>
          <li>ارسال ایمیل گزارش: ${emailCfg.configured ? 'فعال' : 'تنظیم نشده — با برنامه ایمیل خودتان'}</li>
          <li>برای استفاده روی اینترنت، برنامه را پشت HTTPS قرار دهید، <code>ADMIN_PUBLIC_URL</code> را تنظیم کنید و <code>TRUST_PROXY=1</code> را فقط وقتی پشت پراکسی مطمئن هستید فعال کنید.</li>
          <li>پشتیبان‌گیری: از پوشه <code>data/</code> (پایگاه داده) و فایل <code>.env</code> نسخه پشتیبان بگیرید.</li>
        </ul>
        <div class="alert alert-info" style="margin-bottom:0">دسترسی سریع: نشانی پنل را در مرورگر خود ذخیره کنید (Bookmark). لینک فرم اصلی و لینک‌های اختصاصی در بخش «لینک فرم» ساخته می‌شوند.</div>
      </div>
      <div class="card">
        <div class="sub-title" style="margin-top:0">ایمیل بازیابی رمز عبور (فراموشی رمز)</div>
        <p class="muted small">در صفحه ورود، دکمه «رمز عبور را فراموش کرده‌ام» لینک تغییر رمز را به این نشانی می‌فرستد. لینک تا ۳۰ دقیقه اعتبار دارد و فقط یک بار قابل استفاده است.</p>
        <ul class="info-list">
          <li>ایمیل بازیابی فعلی: ${ov.recoveryEmail ? `<span class="ltr">${esc(ov.recoveryEmail)}</span>` : 'تنظیم نشده'}</li>
          <li>ارسال ایمیل: ${emailCfg.configured ? 'فعال — لینک به ایمیل فرستاده می‌شود' : 'تنظیم نشده — لینک روی همین کامپیوتر در فایل <code>data/recovery-link.txt</code> ذخیره می‌شود'}</li>
        </ul>
        <form id="recovery-form" novalidate style="margin-top:10px">
          <div class="field">
            <label class="label" for="rec-email">ایمیل بازیابی جدید</label>
            <input class="input ltr" type="email" id="rec-email" dir="ltr" value="${esc(ov.recoveryEmail || '')}" placeholder="name@example.com">
          </div>
          <div class="field">
            <label class="label" for="rec-pw">رمز عبور فعلی (برای تایید)</label>
            <input class="input ltr" type="password" id="rec-pw" autocomplete="current-password" placeholder="••••••••">
          </div>
          <div id="rec-error" class="alert alert-danger hidden"></div>
          <button type="submit" id="rec-submit" class="btn btn-secondary">ذخیره ایمیل بازیابی</button>
        </form>
      </div>
      <div class="card">
        <div class="sub-title" style="margin-top:0">روشن/خاموش کردن پنل سرمایه‌گذار</div>
        <p class="muted small">با خاموش کردن پنل، فرم سرمایه‌گذار تا روشن کردن دوباره در دسترس نیست. پنل مدیریت همچنان قابل دسترسی است.</p>
        <div id="site-status" class="alert ${ov.siteEnabled ? 'alert-info' : 'alert-danger'}" style="margin-bottom:10px">وضعیت فعلی: ${ov.siteEnabled ? 'روشن' : 'خاموش'}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="site-on-btn" class="btn btn-primary" ${ov.siteEnabled ? 'disabled' : ''} onclick="toggleSite(true)">روشن کردن پنل</button>
          <button type="button" id="site-off-btn" class="btn btn-secondary" ${!ov.siteEnabled ? 'disabled' : ''} onclick="toggleSite(false)">خاموش کردن پنل</button>
        </div>
      </div>
    </div>`;
}

async function toggleSite(enabled) {
  try {
    const res = await fetch('/api/admin/site-toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { toast(data.error || 'عملیات انجام نشد.', 'error'); return; }
    if (state.overview) state.overview.siteEnabled = !!enabled;
    toast(data.message || (enabled ? 'پنل روشن شد.' : 'پنل خاموش شد.'), 'success');
    renderSettings();
  } catch {
    toast('ارتباط با سرور برقرار نشد.', 'error');
  }
}

$('#view-settings').addEventListener('submit', async (e) => {
  const form = e.target;
  if (form && form.id === 'recovery-form') {
    e.preventDefault();
    const errEl = $('#rec-error');
    const btn = $('#rec-submit');
    const email = $('#rec-email').value.trim();
    const currentPassword = $('#rec-pw').value;
    const fail = (msg) => { errEl.textContent = msg; errEl.classList.remove('hidden'); };
    errEl.classList.add('hidden');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('نشانی ایمیل بازیابی معتبر نیست.');
    if (!currentPassword) return fail('رمز عبور فعلی را وارد کنید.');
    btn.disabled = true;
    try {
      const res = await fetch('/api/admin/recovery-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, currentPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { fail(data.error || 'ذخیره ایمیل بازیابی انجام نشد.'); return; }
      if (state.overview) state.overview.recoveryEmail = data.recoveryEmail || email;
      toast(data.message || 'ایمیل بازیابی ذخیره شد.', 'success');
      renderSettings();
    } catch {
      fail('ارتباط با سرور برقرار نشد.');
    } finally {
      btn.disabled = false;
    }
    return;
  }
  if (!form || form.id !== 'password-form') return;
  e.preventDefault();
  const errEl = $('#pw-error');
  const btn = $('#pw-submit');
  const currentPassword = $('#pw-current').value;
  const newPassword = $('#pw-new').value;
  const confirm = $('#pw-confirm').value;
  const fail = (msg) => { errEl.textContent = msg; errEl.classList.remove('hidden'); };
  errEl.classList.add('hidden');
  if (!currentPassword) return fail('رمز عبور فعلی را وارد کنید.');
  if (newPassword.length < 10) return fail('رمز عبور جدید باید حداقل ۱۰ کاراکتر باشد.');
  if (!/[A-Za-zآ-ی]/.test(newPassword) || !/[0-9۰-۹]/.test(newPassword)) return fail('رمز عبور جدید باید هم حرف و هم عدد داشته باشد.');
  if (newPassword !== confirm) return fail('تکرار رمز عبور جدید مطابقت ندارد.');
  btn.disabled = true;
  try {
    const res = await fetch('/api/admin/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { fail(data.error || 'تغییر رمز انجام نشد.'); return; }
    $('#pw-current').value = '';
    $('#pw-new').value = '';
    $('#pw-confirm').value = '';
    toast(data.message || 'رمز عبور تغییر کرد.', 'success');
  } catch {
    fail('ارتباط با سرور برقرار نشد.');
  } finally {
    btn.disabled = false;
  }
});

boot();
