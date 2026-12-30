// Investor form logic: step 1 personal/financial data, step 2 G&L test, step 3 DOSPERT test, step 4 deep ARAB test, then submit.

import { GL_QUESTIONS, DOSPERT_QUESTIONS, ARAB_QUESTIONS } from '/core/riskTest.js';
import { JALALI_MONTHS, jalaliMonthLength, todayJalali, ageFromJalali, isValidJalaliDate } from '/core/jalaali.js';
import { parseAmountInput, groupDigits, toFaDigits } from '/core/format.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const token = location.pathname.split('/').filter(Boolean).pop() || '';
const form = $('#investor-form');
const steps = [$('#step-1'), $('#step-2'), $('#step-3'), $('#step-4')];
const inds = [$('#step-ind-1'), $('#step-ind-2'), $('#step-ind-3'), $('#step-ind-4')];
const errorBox = $('#form-error');
const nextBtn = $('#next-btn');
const prevBtn = $('#prev-btn');
const submitBtn = $('#submit-btn');
const yearSel = $('#birth-year');
const monthSel = $('#birth-month');
const daySel = $('#birth-day');
const agePreview = $('#age-preview');
const questionsEl = $('#questions');
const dospertEl = $('#dospert-questions');
const arabEl = $('#arab-questions');
const answeredCount = $('#answered-count');
const dospertAnsweredCount = $('#dospert-answered-count');
const arabAnsweredCount = $('#arab-answered-count');

const NEXT_LABELS = [
  'مرحله بعد: تست روان‌شناختی اول',
  'مرحله بعد: تست روان‌شناختی دوم',
  'مرحله بعد: تست عمیق سوم',
];

let currentStep = 0;
let busy = false;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showErrorList(errors) {
  errorBox.innerHTML = `<strong>لطفاً موارد زیر را برطرف کنید:</strong><ul>${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul>`;
  errorBox.classList.remove('hidden');
  errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function clearErrors() {
  errorBox.classList.add('hidden');
  errorBox.innerHTML = '';
}

// ---------------- birth date selects ----------------
function populateBirth() {
  const today = todayJalali();
  const years = [];
  for (let y = today.jy - 18; y >= 1310; y -= 1) years.push(y);
  yearSel.innerHTML = '<option value="">سال</option>' + years.map((y) => `<option value="${y}">${toFaDigits(y)}</option>`).join('');
  monthSel.innerHTML = '<option value="">ماه</option>' + JALALI_MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');
  updateDays();
}

function updateDays() {
  const today = todayJalali();
  const y = Number(yearSel.value) || today.jy;
  const m = Number(monthSel.value) || 0;
  const len = m ? jalaliMonthLength(y, m) : 31;
  const prev = daySel.value;
  daySel.innerHTML = '<option value="">روز</option>' + Array.from({ length: len }, (_, i) => i + 1).map((d) => `<option value="${d}">${toFaDigits(d)}</option>`).join('');
  if (prev && Number(prev) <= len) daySel.value = prev;
  updateAgePreview();
}

function updateAgePreview() {
  const y = Number(yearSel.value);
  const m = Number(monthSel.value);
  const d = Number(daySel.value);
  if (isValidJalaliDate(y, m, d)) {
    const age = ageFromJalali(y, m, d);
    agePreview.textContent = age >= 0 ? `سن شما: ${toFaDigits(age)} سال` : 'تاریخ تولد را بررسی کنید.';
  } else {
    agePreview.textContent = 'تاریخ تولد را از فهرست انتخاب کنید (تقویم شمسی).';
  }
}

// ---------------- questions ----------------
function renderQuestionList(container, list, prefix) {
  container.innerHTML = list.map((q) => `
    <fieldset class="question" data-qid="${q.id}">
      <legend class="q-head">
        <span class="q-num">${toFaDigits(q.id)}</span>
        <span class="q-title">${escapeHtml(q.text)}</span>
      </legend>
      <div class="options">
        ${q.options.map((o) => `
          <label class="option">
            <input type="radio" name="${prefix}${q.id}" value="${o.key}">
            <span class="option-mark" aria-hidden="true"></span>
            <span class="option-text">${escapeHtml(o.text)}</span>
          </label>`).join('')}
      </div>
    </fieldset>`).join('');
}

function renderQuestions() {
  renderQuestionList(questionsEl, GL_QUESTIONS, 'q');
  renderQuestionList(dospertEl, DOSPERT_QUESTIONS, 'd');
  renderQuestionList(arabEl, ARAB_QUESTIONS, 'r');
}

function updateAnsweredCount() {
  const answered = GL_QUESTIONS.filter((q) => form.querySelector(`input[name="q${q.id}"]:checked`)).length;
  answeredCount.textContent = toFaDigits(answered);
  const answeredD = DOSPERT_QUESTIONS.filter((q) => form.querySelector(`input[name="d${q.id}"]:checked`)).length;
  dospertAnsweredCount.textContent = toFaDigits(answeredD);
  const answeredR = ARAB_QUESTIONS.filter((q) => form.querySelector(`input[name="r${q.id}"]:checked`)).length;
  arabAnsweredCount.textContent = toFaDigits(answeredR);
}

// ---------------- steps ----------------
function goStep(step) {
  clearErrors();
  currentStep = step;
  steps.forEach((el, i) => el.classList.toggle('hidden', i !== step));
  inds.forEach((el, i) => {
    el.classList.toggle('active', i === step);
    el.classList.toggle('done', i < step);
  });
  prevBtn.classList.toggle('hidden', step === 0);
  nextBtn.classList.toggle('hidden', step === 3);
  submitBtn.classList.toggle('hidden', step !== 3);
  nextBtn.textContent = NEXT_LABELS[step] || 'مرحله بعد';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------- data collection ----------------
function collect() {
  const fd = new FormData(form);
  const glAnswers = {};
  for (const q of GL_QUESTIONS) {
    const v = fd.get(`q${q.id}`);
    if (typeof v === 'string' && v) glAnswers[String(q.id)] = v;
  }
  const dospertAnswers = {};
  for (const q of DOSPERT_QUESTIONS) {
    const v = fd.get(`d${q.id}`);
    if (typeof v === 'string' && v) dospertAnswers[String(q.id)] = v;
  }
  const arabAnswers = {};
  for (const q of ARAB_QUESTIONS) {
    const v = fd.get(`r${q.id}`);
    if (typeof v === 'string' && v) arabAnswers[String(q.id)] = v;
  }
  return {
    name: String(fd.get('name') || '').trim(),
    job: String(fd.get('job') || ''),
    jobOther: String(fd.get('jobOther') || '').trim(),
    birthYear: Number(fd.get('birthYear')) || 0,
    birthMonth: Number(fd.get('birthMonth')) || 0,
    birthDay: Number(fd.get('birthDay')) || 0,
    totalCapital: parseAmountInput(fd.get('totalCapital')),
    isHomeowner: fd.get('isHomeowner') === 'true',
    investAmount: parseAmountInput(fd.get('investAmount')),
    goal: String(fd.get('goal') || ''),
    goalDesc: String(fd.get('goalDesc') || '').trim(),
    horizon: String(fd.get('horizon') || ''),
    maxLoss: Number(fd.get('maxLoss')) || 0,
    contactPhone: String(fd.get('contactPhone') || '').trim(),
    contactEmail: String(fd.get('contactEmail') || '').trim(),
    glAnswers,
    dospertAnswers,
    arabAnswers,
    consent: fd.get('consent') === 'on',
    website: String(fd.get('website') || ''),
  };
}

function validateStep1(data) {
  const errors = [];
  if (data.name.length < 2) errors.push('نام و نام خانوادگی را کامل وارد کنید.');
  if (!data.job) errors.push('شغل خود را انتخاب کنید.');
  if (data.job === 'other' && data.jobOther.length < 2) errors.push('شغل خود را در گزینه «سایر» کوتاه بنویسید.');
  if (!isValidJalaliDate(data.birthYear, data.birthMonth, data.birthDay)) errors.push('تاریخ تولد را از فهرست انتخاب کنید.');
  if (data.totalCapital < 1000000) errors.push('میزان کل سرمایه را به تومان (حداقل ۱٬۰۰۰٬۰۰۰ تومان) وارد کنید.');
  if (data.investAmount < 1000000) errors.push('مبلغ مورد نظر برای سرمایه‌گذاری را به تومان (حداقل ۱٬۰۰۰٬۰۰۰ تومان) وارد کنید.');
  if (data.totalCapital >= 1000000 && data.investAmount > data.totalCapital) errors.push('مبلغ سرمایه‌گذاری نمی‌تواند از میزان کل سرمایه بیشتر باشد.');
  const homeowner = new FormData(form).get('isHomeowner');
  if (homeowner !== 'true' && homeowner !== 'false') errors.push('پاسخ سوال مالکیت مسکن (بله/خیر) را انتخاب کنید.');
  if (!data.goal) errors.push('هدف از سرمایه‌گذاری را انتخاب کنید.');
  if (data.goal === 'other' && data.goalDesc.length < 3) errors.push('هدف سرمایه‌گذاری را در گزینه «سایر» کوتاه توضیح دهید.');
  if (!data.horizon) errors.push('دید سرمایه‌گذاری (افق زمانی) را انتخاب کنید.');
  if (!data.maxLoss) errors.push('حداکثر درصد تحمل ضرر را انتخاب کنید.');
  if (!data.contactPhone) errors.push('شماره تلفن تماس را وارد کنید.');
  else if (!/^[+]?[\d\s()\-]{7,20}$/.test(data.contactPhone.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))))) {
    errors.push('شماره تلفن تماس معتبر نیست.');
  }
  if (data.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.contactEmail)) errors.push('نشانی ایمیل معتبر نیست.');
  return errors;
}

function validateGlAnswers(data) {
  const missing = GL_QUESTIONS.filter((q) => !data.glAnswers[String(q.id)]).length;
  return missing > 0 ? [`به همه سوالات تست اول (گریبل-لیتون) پاسخ دهید (${toFaDigits(missing)} سوال بی‌پاسخ است).`] : [];
}

function validateDospertAnswers(data) {
  const missing = DOSPERT_QUESTIONS.filter((q) => !data.dospertAnswers[String(q.id)]).length;
  return missing > 0 ? [`به همه سوالات تست دوم (DOSPERT) پاسخ دهید (${toFaDigits(missing)} سوال بی‌پاسخ است).`] : [];
}

function validateArabAnswers(data) {
  const missing = ARAB_QUESTIONS.filter((q) => !data.arabAnswers[String(q.id)]).length;
  return missing > 0 ? [`به همه سوالات تست سوم (ARAB) پاسخ دهید (${toFaDigits(missing)} سوال بی‌پاسخ است).`] : [];
}

// ---------------- events ----------------
form.addEventListener('change', (e) => {
  const target = e.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.name === 'job') {
    const wrap = $('#job-other-wrap');
    const isOther = target.value === 'other';
    wrap.classList.toggle('hidden', !isOther);
    if (!isOther) $('#job-other').value = '';
  }
  if (target.name === 'goal') {
    const req = $('#goal-desc-req');
    req.textContent = target.value === 'other' ? '(برای گزینه سایر الزامی است)' : '(اختیاری)';
  }
  if (target.name && (target.name.startsWith('q') || target.name.startsWith('d') || target.name.startsWith('r'))) updateAnsweredCount();
});

yearSel.addEventListener('change', updateDays);
monthSel.addEventListener('change', updateDays);
daySel.addEventListener('change', updateAgePreview);

for (const input of [$('#total-capital'), $('#invest-amount')]) {
  input.addEventListener('input', () => {
    input.value = groupDigits(input.value);
  });
}

nextBtn.addEventListener('click', () => {
  const data = collect();
  let errors = [];
  if (currentStep === 0) errors = validateStep1(data);
  else if (currentStep === 1) errors = validateGlAnswers(data);
  else if (currentStep === 2) errors = validateDospertAnswers(data);
  if (errors.length) {
    showErrorList(errors);
    return;
  }
  goStep(currentStep + 1);
});

prevBtn.addEventListener('click', () => {
  if (currentStep > 0) goStep(currentStep - 1);
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (busy) return;
  clearErrors();

  const data = collect();
  const errors = [];
  if (currentStep !== 3) {
    errors.push('برای ثبت فرم، ابتدا مراحل قبل را کامل کنید.');
  }
  errors.push(...validateArabAnswers(data));
  if (!data.consent) errors.push('برای ثبت فرم، تایید نهایی اطلاعات را علامت بزنید.');
  if (errors.length) {
    showErrorList(errors);
    return;
  }

  busy = true;
  submitBtn.disabled = true;
  const originalLabel = submitBtn.textContent;
  submitBtn.innerHTML = '<span class="spinner"></span> در حال ثبت…';

  try {
    const res = await fetch(`/api/form/${encodeURIComponent(token)}/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      showErrorList(Array.isArray(payload.errors) && payload.errors.length ? payload.errors : [payload.error || 'ارسال فرم انجام نشد؛ لطفاً دوباره تلاش کنید.']);
      return;
    }
    showResult(payload);
  } catch {
    showErrorList(['ارتباط با سرور برقرار نشد. اتصال اینترنت خود را بررسی کنید و دوباره تلاش کنید.']);
  } finally {
    busy = false;
    submitBtn.disabled = false;
    submitBtn.textContent = originalLabel;
  }
});

function bandKeyForScore(score) {
  if (score <= 2) return 'very_low';
  if (score <= 4) return 'low';
  if (score <= 6) return 'moderate';
  if (score <= 8) return 'growth';
  return 'aggressive';
}

function showResult(result) {
  const score = Number(result.riskScore) || 1;
  const key = bandKeyForScore(score);
  const ring = $('#result-ring');
  ring.className = `result-ring band-${key}`;
  ring.style.setProperty('--deg', `${score * 36}deg`);
  $('#result-score').textContent = toFaDigits(score);
  const bandEl = $('#result-band');
  bandEl.className = `result-band band-${key}`;
  bandEl.textContent = result.bandLabel || '';
  $('#result-desc').textContent = result.bandDescription || '';
  $('#result-ref').textContent = result.ref || '';

  // Personal info (only this section + psychology result is shown to the investor).
  const p = result.personal || {};
  const personalRows = [
    ['نام و نام خانوادگی', p.name ? escapeHtml(p.name) : '—'],
    ['شماره تلفن تماس', p.phone ? `<span class="ltr">${escapeHtml(p.phone)}</span>` : '—'],
    ['نشانی ایمیل', p.email ? `<span class="ltr">${escapeHtml(p.email)}</span>` : '—'],
    ['شغل', p.job ? escapeHtml(p.job) : '—'],
    ['سن', p.age ? `${toFaDigits(p.age)} سال` : '—'],
    ['مبلغ سرمایه‌گذاری', p.investAmount ? `${groupDigits(String(p.investAmount))} تومان` : '—'],
  ];
  const personalEl = $('#result-personal');
  if (personalEl) {
    personalEl.innerHTML = personalRows.map(([k, v]) => `<div class="kv"><div class="kv-label">${k}</div><div class="kv-value">${v}</div></div>`).join('');
  }

  // Psychology test result as percent.
  const ps = result.psych || {};
  const bars = [
    ['تست اول — گریبل-لیتون', ps.glPercent],
    ['تست دوم — DOSPERT', ps.dospertPercent],
    ['تست سوم — ARAB (عمیق)', ps.arabPercent],
    ['نمره ترکیبی روان‌شناختی', ps.combinedPercent],
    ['نمره نهایی ریسک‌پذیری', ps.riskPercent],
  ];
  const barsEl = $('#result-bars');
  if (barsEl) {
    barsEl.innerHTML = bars.map(([label, val]) => {
      const n = Math.max(0, Math.min(100, Number(val) || 0));
      return `<div class="psych-bar"><div class="psych-bar-head"><span>${label}</span><b>${toFaDigits(n)}٪</b></div><div class="meter-track"><div class="meter-fill" style="width:${n}%"></div></div></div>`;
    }).join('');
  }

  $('#form-area').classList.add('hidden');
  $('#result-area').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------- init ----------------
async function init() {
  try {
    const res = await fetch(`/api/form/${encodeURIComponent(token)}`);
    if (!res.ok) throw new Error('invalid');
    const meta = await res.json();
    if (meta.advisorName) document.title = `${meta.advisorName} | Mrcapitali`;
  } catch {
    $('#loading').classList.add('hidden');
    $('#invalid').classList.remove('hidden');
    return;
  }
  populateBirth();
  renderQuestions();
  $('#loading').classList.add('hidden');
  $('#form-area').classList.remove('hidden');
}

init();
